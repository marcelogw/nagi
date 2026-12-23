#!/usr/bin/env node
/**
 * Takes the README's screenshots, each screen in both themes.
 *
 * Run by hand when a pictured screen changes, and commit the result:
 * `node scripts/make-screenshots.mjs`. It starts its own dev server.
 *
 * The household is made up, and goes in through Settings → Import a backup, so
 * the app checks it like any other file: a picture cannot show a state the app
 * would refuse. The clock is fixed, so a retake differs only where the app does.
 */
import { mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const OUT = 'docs/screenshots'
const TODAY = new Date(2026, 6, 16, 10, 0)
const MONTH = '2026-07'
const MONTHS = ['2026-02', '2026-03', '2026-04', '2026-05', '2026-06', MONTH]
const MONTHS_AHEAD = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const STAMP = '2026-01-01T00:00:00.000Z'

const THEMES = ['light', 'dark']
const WIDE = { width: 1280, height: 900 }
const PHONE = { width: 390, height: 844 }
const SHOTS = [
  { name: 'month', path: `/months/${MONTH}`, ready: 'monthly-view', viewport: WIDE },
  { name: 'dashboard', path: '/dashboard', ready: 'dashboard-screen', viewport: WIDE },
  { name: 'goals', path: '/goals', ready: 'goals-screen', viewport: WIDE },
  { name: 'month-phone', path: `/months/${MONTH}`, ready: 'monthly-view', viewport: PHONE },
  { name: 'goals-phone', path: '/goals', ready: 'goals-screen', viewport: PHONE },
]

/** An entry on `day` of `month`. Amounts are cents, as everywhere. */
const entry = (month, day, name, amount, categoryId, extra = {}) => ({
  id: `${month}-${categoryId}-${name}`,
  month,
  date: `${month}-${String(day).padStart(2, '0')}`,
  name,
  amount,
  categoryId,
  createdAt: STAMP,
  updatedAt: STAMP,
  ...extra,
})

const byMonth = (entries) => Object.groupBy(entries, (e) => e.month)

/** One amount per month of `MONTHS`; a zero is a month without the entry. */
const series = (day, name, categoryId, amounts, extra) =>
  amounts.flatMap((amount, i) =>
    amount === 0 ? [] : [entry(MONTHS[i], day, name, amount, categoryId, extra)],
  )

const rule = (id, kind, day, name, amount, categoryId, exceptions = {}) => ({
  id,
  kind,
  startMonth: '2026-01',
  endMonth: null,
  template: { name, day, amount, categoryId },
  exceptions,
})

const saved = (goalId, categoryId, name, amounts) =>
  series(6, name, categoryId, amounts, { goalId, confirmed: true })

/** Money planned for the months ahead: what draws a goal's forecast. */
const planned = (goalId, categoryId, name, amount, months) =>
  months.map((month) => entry(month, 6, name, amount, categoryId, { goalId, confirmed: false }))

const goal = (id, name, icon, color, targetAmount, deadline) => ({
  id,
  name,
  icon,
  color,
  targetAmount,
  deadline,
  status: 'active',
  createdAt: STAMP,
})

const HOUSEHOLD = {
  exportedAt: STAMP,
  creditCards: [
    { id: 'everyday', name: 'Everyday card', color: '#2F6FED', limit: 400000, order: 0 },
    { id: 'travel', name: 'Travel card', color: '#E8703A', limit: 250000, order: 1 },
  ],
  incomes: byMonth([
    ...series(11, 'Weekend design work', 'extra-income', [40000, 0, 65000, 30000, 0, 52000]),
  ]),
  expenses: byMonth([
    ...series(
      10,
      'Everyday card bill',
      'groceries',
      [118000, 109500, 124200, 112800, 131000, 116400],
      { cardId: 'everyday' },
    ),
    ...series(12, 'Travel card bill', 'leisure', [21000, 34500, 18000, 46000, 27500, 38200], {
      cardId: 'travel',
    }),
    ...series(8, 'Electricity and water', 'utilities', [16400, 15100, 13800, 14200, 17600, 18900]),
    ...series(14, 'Dentist', 'health', [0, 18000, 0, 0, 24000, 0]),
    ...series(15, 'Car service', 'transport', [0, 0, 32000, 0, 0, 14500]),
  ]),
  savingsEntries: byMonth([
    ...saved(
      'reserve',
      'reserve',
      'Emergency fund',
      [120000, 120000, 100000, 120000, 90000, 120000],
    ),
    ...saved('trip', 'objectives', 'Lisbon in spring', [30000, 40000, 30000, 40000, 30000, 45000]),
    ...saved('bikes', 'objectives', 'Two bikes', [0, 0, 25000, 35000, 40000, 20000]),
    ...planned('reserve', 'reserve', 'Emergency fund', 80000, MONTHS_AHEAD),
    ...planned('trip', 'objectives', 'Lisbon in spring', 30000, MONTHS_AHEAD),
  ]),
  recurrences: [
    rule('pay-one', 'income', 5, 'Salary · Ana', 410000, 'salary'),
    rule('pay-two', 'income', 5, 'Salary · Sam', 325000, 'salary'),
    rule('rent', 'expense', 5, 'Rent', 185000, 'housing'),
    rule('internet', 'expense', 9, 'Internet', 6500, 'utilities'),
    rule('daycare', 'expense', 7, 'After-school club', 42000, 'education', {
      [MONTH]: { override: { amount: 28000 } },
    }),
  ],
  installments: [
    {
      id: 'sofa',
      name: 'Sofa',
      cardId: 'everyday',
      categoryId: 'housing',
      day: 10,
      totalInstallments: 10,
      amountPerInstallment: 14900,
      startMonth: '2026-04',
    },
  ],
  goals: [
    goal('reserve', 'Emergency fund', 'shield', '#1F8A70', 1200000, '2026-12'),
    goal('trip', 'Lisbon in spring', 'plane', '#2F6FED', 480000, '2027-04'),
    goal('bikes', 'Two bikes', 'bike', '#E8703A', 120000, '2026-07'),
  ],
  horizon: '2027-12',
}

const server = await createServer({ server: { port: 0 }, logLevel: 'error' })
await server.listen()
const base = server.resolvedUrls.local[0].replace(/\/$/, '')
const browser = await chromium.launch()

try {
  mkdirSync(OUT, { recursive: true })
  for (const theme of THEMES) {
    const context = await browser.newContext({
      locale: 'en-US',
      reducedMotion: 'reduce',
      deviceScaleFactor: 2,
    })
    const page = await context.newPage()
    await page.clock.setFixedTime(TODAY)
    await page.addInitScript((chosen) => {
      const state = { locale: 'en', currency: 'USD', theme: chosen, lastExportedAt: null }
      localStorage.setItem('nagi-settings', JSON.stringify({ state, version: 0 }))
    }, theme)

    await page.goto(`${base}/settings`)
    await page.getByTestId('settings-screen').waitFor()
    // The app's own categories and version, so this file holds no copy of them.
    const own = await page.evaluate(async () => {
      const [{ DEFAULT_CATEGORIES }, { SNAPSHOT_VERSION }] = await Promise.all([
        import('/src/domain/categories.ts'),
        import('/src/persistence/export.ts'),
      ])
      return { categories: DEFAULT_CATEGORIES, version: SNAPSHOT_VERSION }
    })
    await page.getByTestId('backup-file').setInputFiles({
      name: 'household.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ ...HOUSEHOLD, ...own })),
    })
    await page.getByTestId('import-only').click()
    await page.getByTestId('import-confirm').waitFor({ state: 'hidden' })

    for (const { name, path, ready, viewport } of SHOTS) {
      await page.setViewportSize(viewport)
      await page.goto(base + path)
      await page.getByTestId(ready).waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: `${OUT}/${name}-${theme}.png`, animations: 'disabled' })
    }
    await context.close()
  }
} finally {
  await browser.close()
  await server.close()
}
