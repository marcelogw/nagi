/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'

/**
 * /dashboard: the window control, the months it names, the totals, and the
 * empty states.
 * A rule is written straight into IndexedDB in the shape the ledger store
 * persists, and the clock is pinned to the month the mockup is drawn in.
 */

const TODAY = new Date(2026, 6, 16, 10, 0)

async function seedRule(
  page: Page,
  startMonth: string,
  {
    amount = 180000,
    income,
    incomeStart = startMonth,
  }: { amount?: number; income?: number; incomeStart?: string } = {},
) {
  await page.goto('/dashboard')
  await expect(page.getByTestId('dashboard-screen')).toBeVisible()
  const ledger = JSON.stringify({
    state: {
      incomes: {},
      expenses: {},
      savingsEntries: {},
      recurrences: [
        {
          id: 'rent',
          kind: 'expense',
          startMonth,
          endMonth: null,
          template: { name: 'Rent', day: 5, amount, categoryId: 'housing' },
          exceptions: {},
        },
        ...(income === undefined
          ? []
          : [
              {
                id: 'salary',
                kind: 'income',
                startMonth: incomeStart,
                endMonth: null,
                template: { name: 'Salary', day: 5, amount: income, categoryId: 'other-income' },
                exceptions: {},
              },
            ]),
      ],
      horizon: '2026-12',
    },
    version: 3,
  })
  await page.evaluate(
    (value) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('keyval-store')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('keyval', 'readwrite')
          tx.objectStore('keyval').put(value, 'nagi-ledger')
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    ledger,
  )
  await page.goto('/dashboard')
}

const chosen = (page: Page) => page.getByTestId('dashboard-window').locator('input:checked')

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY)
})

test('a fresh install shows the empty state, which leads to the month', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.getByTestId('dashboard-empty')).toBeVisible()
  await expect(page.getByTestId('dashboard-window')).toHaveCount(0)

  await page.getByTestId('dashboard-empty-action').click()
  await expect(page).toHaveURL(/\/months\/2026-07$/)
})

test('the window survives a reload, and Back leaves the screen', async ({ page }) => {
  await seedRule(page, '2025-01')
  await expect(chosen(page)).toHaveValue('half-year')

  await page.getByTestId('nav-rail').getByTestId('nav-link-goals').click()
  await page.getByTestId('nav-rail').getByTestId('nav-link-dashboard').click()

  const control = page.getByTestId('dashboard-window')
  await control.locator('label').first().click()
  await expect(page).toHaveURL(/window=two-months/)
  await control.locator('label').nth(1).click()
  await expect(page).toHaveURL(/window=quarter/)

  await page.reload()
  await expect(chosen(page)).toHaveValue('quarter')

  await page.goBack()
  await expect(page).toHaveURL(/\/goals$/)
})

test('the control fits a phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await seedRule(page, '2025-01')
  await expect(page.getByTestId('dashboard-window')).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBe(0)
})

test('the totals follow the window, and an amber Sobrou says so', async ({ page }) => {
  await seedRule(page, '2025-01')
  await expect(page.getByTestId('dashboard-total-expenses')).toContainText('10,800')
  const netBalance = page.getByTestId('dashboard-total-net-balance')
  await expect(netBalance).toContainText('10,800')
  await expect(netBalance).toHaveAttribute('data-attention', 'true')

  await page.getByTestId('dashboard-window').locator('label').first().click()
  await expect(page.getByTestId('dashboard-total-expenses')).toContainText('3,600')
})

for (const { width, amount, income, rows } of [
  { width: 360, amount: 123_456_700, rows: 4 },
  { width: 960, amount: 123_456_700, rows: 2 },
  { width: 1200, amount: 1_234_500, rows: 1 },
  // Too long for one row: the last tile wraps.
  { width: 1200, amount: 3_703_701_000, income: 1_234_567_000, rows: 2 },
]) {
  test(`totals of ${amount} a month fit in ${rows} row(s) at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    // Spending past the income: Sobrou is negative, the longest figure there is.
    await seedRule(page, '2025-01', { amount, income })
    const tiles = page.getByTestId('dashboard-totals').locator('> div')
    await expect(tiles).toHaveCount(4)

    const tops = await tiles.evaluateAll((all) =>
      all.map((tile) => Math.round(tile.getBoundingClientRect().top)),
    )
    expect(new Set(tops).size).toBe(rows)
    // The figure's own box, so running into the tile's padding counts too.
    const clipped = await tiles
      .locator('dd')
      .evaluateAll((all) => all.filter((figure) => figure.scrollWidth > figure.clientWidth).length)
    expect(clipped).toBe(0)
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBe(0)
  })
}

for (const width of [360, 960, 1200]) {
  test(`a change of many digits stays inside its tile at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    // Nothing before this month, but for the income that opens the window.
    await seedRule(page, '2026-07', { amount: 123_456_700, incomeStart: '2025-01', income: 100 })
    const badges = page.getByTestId('dashboard-totals').locator('dd:nth-of-type(2)')
    await expect(badges).toHaveCount(4)
    await expect(badges.nth(1)).toContainText('1,234,567')
    const clipped = await badges.evaluateAll(
      (all) => all.filter((badge) => badge.scrollWidth > badge.clientWidth).length,
    )
    expect(clipped).toBe(0)
  })
}

for (const width of [360, 960, 1320]) {
  test(`a year of bars fits at ${width}px, none touching the next`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await seedRule(page, '2025-01', { amount: 700_000, income: 990_000 })
    await page.getByTestId('dashboard-window').locator('label').last().click()
    const bars = page.getByTestId('monthly-bars')
    await expect(bars.getByTestId('monthly-bar-income')).toHaveCount(12)

    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBe(0)
    // No two bars touch, whatever the month was squeezed to.
    const boxes = await bars
      .locator('path')
      .evaluateAll((all) => all.map((bar) => bar.getBoundingClientRect().toJSON()))
    for (const [index, box] of boxes.slice(1).entries())
      expect(box.left).toBeGreaterThan(boxes[index]!.right)
  })
}

for (const width of [360, 960, 1320]) {
  test(`a year of lines keeps its dots and names inside the card at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await seedRule(page, '2025-01', { amount: 990_000, income: 700_000 })
    await page.getByTestId('dashboard-window').locator('label').last().click()
    const card = page.getByTestId('savings-lines')
    await expect(card.getByTestId('savings-dot-netBalance')).toHaveCount(12)

    const outside = await card.evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return [...element.querySelectorAll('circle, span.capitalize')].filter((part) => {
        const box = part.getBoundingClientRect()
        return box.left < left || box.right > right
      }).length
    })
    expect(outside).toBe(0)
    // The names that show do not run into each other.
    const names = await card
      .locator('span.capitalize')
      .evaluateAll((all) =>
        all
          .filter((name) => getComputedStyle(name).visibility === 'visible')
          .map((name) => name.getBoundingClientRect().toJSON()),
      )
    for (const [index, box] of names.slice(1).entries())
      expect(box.left).toBeGreaterThan(names[index]!.right)
  })
}

for (const width of [360, 960, 1200]) {
  test(`the donut's figure stays inside the ring at ${width}px, in both modes`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await seedRule(page, '2025-01', { amount: 123_456_700 })
    const donut = page.getByTestId('spending-donut')
    const figure = donut.getByTestId('spending-donut-total').locator('span').first()
    // The ring's hole, 85 of the drawing's 128 pixels across.
    const fits = async () => expect((await figure.boundingBox())!.width).toBeLessThan(85)

    await expect(figure).toContainText('7,407,402')
    await fits()
    await donut.locator('label').first().click()
    await expect(figure).toContainText('1,234,567')
    await fits()
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBe(0)
  })
}

for (const { width, together } of [
  { width: 1199, together: false },
  { width: 1200, together: true },
]) {
  test(`the lines and the donut ${together ? 'share a row' : 'stack'} at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await seedRule(page, '2025-01')
    await expect(page.getByTestId('spending-donut')).toBeVisible()
    // Both in one go: the screen is still rising into place, so two separate
    // measurements can fall on two different frames.
    const [lines, donut] = await page
      .locator('[data-testid="savings-lines"], [data-testid="spending-donut"]')
      .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().top))
    expect(donut === lines).toBe(together)
  })
}
