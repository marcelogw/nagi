/// <reference lib="dom" />
import { devices, expect, test, type Locator } from '@playwright/test'

/**
 * What a finger, a keyboard and a screen reader need on every route (#199), as
 * far as a browser can check it. On /categories, which a fresh install fills.
 */

/** The size of the area that answers a tap, whatever is drawn. */
const tapArea = (control: Locator) =>
  control.evaluate((element) => {
    element.scrollIntoView({ block: 'center' })
    const box = element.getBoundingClientRect()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    const reach = (dx: number, dy: number) => {
      let steps = 0
      while (
        steps < 60 &&
        element.contains(document.elementFromPoint(x + dx * (steps + 1), y + dy * (steps + 1)))
      )
        steps++
      return steps
    }
    return { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 }
  })

/** 44px, less one for a box that starts between two pixels. */
const TOUCH_FLOOR = 43

test.describe('on a phone', () => {
  const { viewport, hasTouch, isMobile } = devices['Pixel 5']
  test.use({ viewport, hasTouch, isMobile })

  test('a control drawn small still takes a finger', async ({ page }) => {
    await page.goto('/categories')
    const row = page.getByTestId('category-row-food')
    const controls = [
      page.getByTestId('category-reorder-food'),
      row.getByTestId('category-edit-food'),
      row.getByTestId('category-delete-food'),
      page.getByTestId('category-new'),
    ]
    for (const control of controls) {
      const { width, height } = await tapArea(control)
      expect(width).toBeGreaterThanOrEqual(TOUCH_FLOOR)
      expect(height).toBeGreaterThanOrEqual(TOUCH_FLOOR)
    }

    await page.getByTestId('category-new').click()
    const form = page.getByTestId('category-form-dialog')
    for (const name of ['Blue', 'Shopping cart', 'Expense']) {
      const control = form
        .getByRole('button', { name, exact: true })
        .or(form.locator('label', { hasText: name }))
      const { width, height } = await tapArea(control)
      expect(width).toBeGreaterThanOrEqual(TOUCH_FLOOR)
      expect(height).toBeGreaterThanOrEqual(TOUCH_FLOOR)
    }

    // The grid has fewer columns here, and the arrows follow what is drawn.
    const below = await form.getByRole('button', { name: 'Tag' }).evaluate((first: HTMLElement) => {
      const next = [...first.parentElement!.querySelectorAll<HTMLButtonElement>('button')].find(
        (icon) => icon.offsetTop > first.offsetTop,
      )
      return next?.getAttribute('aria-label')
    })
    await form.getByRole('button', { name: 'Tag' }).press('ArrowDown')
    await expect(form.getByRole('button', { name: below!, exact: true })).toBeFocused()
  })
})

test('the keyboard reorders a list and keeps its place in it', async ({ page }) => {
  await page.goto('/categories')
  const order = () =>
    page
      .locator('[data-testid^="category-row-"]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid')))
  const handle = page.getByTestId('category-reorder-food')
  await handle.focus()
  const before = await order()

  for (const key of ['Alt+ArrowDown', 'Alt+ArrowDown', 'Alt+ArrowUp', 'Alt+ArrowUp']) {
    const last = await order()
    await page.keyboard.press(key)
    await expect.poll(order).not.toEqual(last)
    await expect(handle).toBeFocused()
  }
  expect(await order()).toEqual(before)
})

test('leaving a confirmation gives the focus back to what opened it', async ({ page }) => {
  await page.goto('/categories')
  const remove = page.getByTestId('category-delete-food')
  await remove.press('Enter')
  await expect(page.getByTestId('delete-category-cancel')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
})

test('closing a dialog leaves alone a reader who has already moved on', async ({ page }) => {
  await page.goto('/categories')
  const edit = page.getByTestId('category-edit-food')
  await edit.press('Enter')
  const dialog = page.getByTestId('category-form-dialog')
  await expect(dialog).toBeVisible()

  // Escape, then away while the dialog is still fading out.
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('category-reorder-food')).toBeFocused()
})

test('a list longer than its dialog scrolls from the keyboard', async ({ page }) => {
  await page.goto('/cards')
  await page.getByTestId('card-new').click()
  await page.getByTestId('card-name').fill('Nubank')
  await page.getByTestId('card-form-submit').click()
  const detail = page.locator('[data-testid^="card-detail-"]').first()
  await expect(detail).toBeVisible()
  const cardId = (await detail.getAttribute('data-testid'))!.replace('card-detail-', '')
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const now = new Date()
        const installments = Array.from({ length: 30 }, (_, index) => ({
          id: `plan-${index}`,
          name: `Plan ${index}`,
          cardId: id,
          categoryId: 'food',
          day: 5,
          totalInstallments: 10,
          amountPerInstallment: 1000,
          startMonth: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
        }))
        const request = indexedDB.open('keyval-store')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const tx = request.result.transaction('keyval', 'readwrite')
          const value = JSON.stringify({ state: { installments, goals: [] }, version: 2 })
          tx.objectStore('keyval').put(value, 'nagi-planning')
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      }),
    cardId,
  )
  await page.reload()
  await detail.press('Enter')

  const lists = page.getByTestId('card-detail-lists')
  await expect(lists).toHaveAttribute('tabindex', '0')
  await page.keyboard.press('Tab')
  if (!(await lists.evaluate((element) => element === document.activeElement)))
    await page.keyboard.press('Tab')
  await expect(lists).toBeFocused()
  await page.keyboard.press('End')
  await expect.poll(() => lists.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
})

test('a confirmation taller than the screen can be read from the keyboard', async ({ page }) => {
  // A 1280×1024 screen at 400% zoom.
  await page.setViewportSize({ width: 320, height: 256 })
  await page.goto('/settings')
  await expect(page.getByTestId('settings-screen')).toBeVisible()
  const own = await page.evaluate(async () => {
    const [categories, backup] = await Promise.all([
      import('/src/domain/categories.ts' as string),
      import('/src/persistence/export.ts' as string),
    ])
    return { categories: categories.DEFAULT_CATEGORIES, version: backup.SNAPSHOT_VERSION }
  })
  const file = {
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        ...own,
        exportedAt: '2026-01-01T00:00:00.000Z',
        creditCards: [{ id: 'one', name: 'One', color: '#2F6FED', limit: null, order: 0 }],
        incomes: {},
        expenses: {},
        savingsEntries: {},
        cardBills: {},
        recurrences: [],
        installments: [],
        goals: [],
        horizon: '2030-12',
      }),
    ),
  }
  await page.getByTestId('backup-file').setInputFiles(file)
  await page.getByTestId('import-only').click()
  await expect(page.getByTestId('toast')).toBeVisible()
  await expect(page.getByTestId('import-confirm')).toBeHidden()
  // Now there is something to replace, so the question has two answers and a ✕.
  await page.getByTestId('backup-file').setInputFiles(file)

  const text = page.getByTestId('confirm-scroll')
  await expect(text).toHaveRole('group')
  await expect(text).toHaveAccessibleName(
    await page.getByRole('heading', { level: 2 }).last().innerText(),
  )
  // The ✕ has the focus first; what there is to read comes before the answers.
  await expect(page.getByTestId('import-confirm').getByRole('button').first()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(text).toBeFocused()
  await page.keyboard.press('End')
  await expect.poll(() => text.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
})

test.describe('on a small phone', () => {
  test.use({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    locale: 'pt-BR',
  })

  test('no category name is cut by the buttons beside it', async ({ page }) => {
    await page.goto('/categories')
    await expect(page.getByTestId('category-row-food')).toBeVisible()
    const cut = await page
      .locator('[data-testid^="category-row-"] > span:not([aria-hidden])')
      .evaluateAll((names) =>
        names
          .filter((n) => n.scrollWidth > n.clientWidth || n.scrollHeight > n.clientHeight + 1)
          .map((n) => n.textContent),
      )
    expect(cut).toEqual([])
  })

  test('a tap at the top of the deadline’s year lands on the year', async ({ page }) => {
    await page.goto('/goals')
    await page.getByTestId('goals-new').first().click()
    const year = page.getByTestId('goal-deadline-year')
    await year.scrollIntoViewIfNeeded()
    const box = (await year.boundingBox())!
    // Along the top edge, where the checkbox above it used to reach.
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x!, y!)?.closest('label, input')?.tagName,
      [box.x + box.width - 20, box.y + 1],
    )
    expect(hit).toBe('INPUT')
  })
})
