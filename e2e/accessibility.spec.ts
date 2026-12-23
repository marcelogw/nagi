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
