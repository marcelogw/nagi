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
  { kind = 'expense', amount = 180000 }: { kind?: 'income' | 'expense'; amount?: number } = {},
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
          kind,
          startMonth,
          endMonth: null,
          template: { name: 'Rent', day: 5, amount, categoryId: 'housing' },
          exceptions: {},
        },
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

for (const width of [360, 960, 1200]) {
  test(`seven-digit totals fit their tiles at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await seedRule(page, '2025-01', { kind: 'income', amount: 123_456_700 })
    await expect(page.getByTestId('dashboard-total-income')).toContainText('7,407,402')

    const overflowing = await page
      .getByTestId('dashboard-totals')
      .locator('> div')
      .evaluateAll((tiles) => tiles.filter((tile) => tile.scrollWidth > tile.clientWidth).length)
    expect(overflowing).toBe(0)
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sideways).toBe(0)
  })
}
