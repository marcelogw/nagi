/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'

/**
 * /goals — cards #175, #176 and #178: the summary, the goals as cards and
 * as a list, the filter, the sort, an overdue goal, the goal form, the
 * contribution, and delete with confirmation.
 *
 * Most tests write goals and entries straight into IndexedDB in the shape
 * the stores persist, then load the screen. The clock is pinned to 16 July 2026, the month the mockup's data
 * is read in.
 */

const TODAY = new Date(2026, 6, 16, 10, 0)
const NOW = '2026-01-01T00:00:00.000Z'

type SeedGoal = {
  id: string
  name: string
  icon: string
  targetAmount: number
  deadline?: string
  status?: 'active' | 'completed'
}

const GOALS: SeedGoal[] = [
  {
    id: 'reserve',
    name: 'Emergency fund',
    icon: 'shield',
    targetAmount: 2400000,
    deadline: '2026-12',
  },
  { id: 'trip', name: 'Year-end trip', icon: 'plane', targetAmount: 900000, deadline: '2026-12' },
  { id: 'laptop', name: 'New laptop', icon: 'laptop', targetAmount: 650000, deadline: '2026-07' },
  { id: 'car', name: 'Car down payment', icon: 'car', targetAmount: 4000000 },
  {
    id: 'course',
    name: 'Language course',
    icon: 'graduation-cap',
    targetAmount: 300000,
    deadline: '2026-05',
  },
]

/** Confirmed unless said otherwise: [goal, month, cents, confirmed?]. */
const SAVINGS: [string, string, number, boolean?][] = [
  ['reserve', '2026-05', 1460000],
  ['reserve', '2026-07', 100000],
  ['reserve', '2026-09', 360000, false],
  ['trip', '2026-06', 375000],
  ['trip', '2026-07', 40000],
  ['trip', '2026-10', 500000, false],
  ['laptop', '2026-06', 650000],
  ['car', '2026-05', 830000],
  ['car', '2026-11', 420000, false],
  ['course', '2026-04', 120000],
]

/** `scale` multiplies every amount, for the long figures. */
async function seed(page: Page, scale = 1) {
  const goals = GOALS.map((goal) => ({
    color: '#2F6FED',
    status: 'active',
    createdAt: NOW,
    ...goal,
    targetAmount: goal.targetAmount * scale,
    ...(goal.status === 'completed' ? { completedAt: NOW } : {}),
  }))
  const savingsEntries: Record<string, unknown[]> = {}
  SAVINGS.forEach(([goalId, month, amount, confirmed = true], index) => {
    ;(savingsEntries[month] ??= []).push({
      id: `savings-${index}`,
      month,
      date: `${month}-05`,
      name: 'Saved',
      amount: amount * scale,
      categoryId: 'objectives',
      goalId,
      confirmed,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })
  const records = {
    'nagi-planning': JSON.stringify({ state: { installments: [], goals }, version: 2 }),
    'nagi-ledger': JSON.stringify({
      state: {
        incomes: {},
        expenses: {},
        savingsEntries,
        recurrences: [],
        horizon: '2026-12',
      },
      version: 3,
    }),
  }

  await page.goto('/dashboard')
  await expect(page.getByTestId('app-shell')).toBeVisible()
  await page.evaluate(
    (values) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('keyval-store')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('keyval', 'readwrite')
          for (const [key, value] of Object.entries(values))
            tx.objectStore('keyval').put(value, key)
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    records,
  )
  await page.goto('/goals')
  await expect(page.getByTestId('goals-screen')).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY)
})

test('a fresh install shows the empty state', async ({ page }) => {
  await page.goto('/goals')
  await expect(page.getByTestId('goals-empty')).toBeVisible()
  await expect(page.getByTestId('goals-summary')).toHaveCount(0)
})

test('the summary adds every goal up', async ({ page }) => {
  await seed(page)
  const summary = page.getByTestId('goals-summary')
  // 1,560,000 + 415,000 + 650,000 + 830,000 + 120,000 cents saved.
  await expect(summary).toContainText('R$35,750')
  await expect(summary).toContainText('of R$82,500.00 across 5 goals')
  await expect(summary).toContainText('43% of the total reached')
  await expect(summary).toContainText('R$1,400')
  await expect(summary).toContainText('1 of 5')
})

test('each goal reads its status', async ({ page }) => {
  await seed(page)
  await expect(page.getByTestId('goal-card-reserve')).toHaveAttribute('data-status', 'behind')
  await expect(page.getByTestId('goal-card-reserve')).toContainText(
    'Save R$1,680.00/month for 5 months to get there.',
  )
  await expect(page.getByTestId('goal-card-trip')).toHaveAttribute('data-status', 'on-track')
  await expect(page.getByTestId('goal-card-trip')).toContainText(
    'On track to reach it by the deadline.',
  )
  await expect(page.getByTestId('goal-card-laptop')).toContainText(
    'Goal reached — target complete.',
  )
  await expect(page.getByTestId('goal-card-car')).toContainText(
    'No deadline — save at your own pace.',
  )
  await expect(page.getByTestId('goal-card-course')).toContainText('Was due May 2026')
})

test('an overdue goal can be marked as done', async ({ page }) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Mark as done' }).click()
  await expect(course).toHaveAttribute('data-status', 'completed')
  // Done short of its target: no "target complete" seal, the bar keeps its 40%.
  await expect(course).toContainText('Marked as done before reaching the target.')
  await expect(course).not.toContainText('Goal reached — target complete.')
  await expect(course.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
  await expect(course.getByRole('heading', { name: 'Language course' })).toBeFocused()
  await expect(page.getByTestId('goals-summary')).toContainText('2 of 5')
})

test('the filter and the sort change what is shown and in what order', async ({ page }) => {
  await seed(page)
  const ids = async () =>
    page
      .getByTestId('goals-list')
      .locator('[data-testid^="goal-card-"]')
      .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-testid')))

  expect(await ids()).toEqual([
    'goal-card-course',
    'goal-card-laptop',
    'goal-card-reserve',
    'goal-card-trip',
    'goal-card-car',
  ])

  await page.getByTestId('goals-filter').getByText('Done', { exact: true }).click()
  expect(await ids()).toEqual(['goal-card-laptop'])
  await expect(page.getByTestId('goals-count')).toHaveText('1 goal')

  await page.getByTestId('goals-filter').getByText('In progress', { exact: true }).click()
  await page.getByTestId('goals-sort').click()
  await page.getByRole('menuitemradio', { name: 'Name (A–Z)' }).click()
  await expect(page.getByTestId('goals-sort')).toHaveText('Name')
  expect(await ids()).toEqual([
    'goal-card-car',
    'goal-card-reserve',
    'goal-card-course',
    'goal-card-trip',
  ])
})

test('the list view shows a row per goal', async ({ page }) => {
  await seed(page)
  await page.getByTestId('goals-view-list').click()
  await expect(page.getByTestId('goals-list')).toHaveAttribute('data-view', 'list')
  await expect(page.getByTestId('goal-row-trip')).toContainText('On track')
  await expect(page.getByTestId('goal-row-laptop')).toContainText('Reached')
  await expect(page.getByTestId('goal-row-course')).toContainText('Was due May 2026')
})

test('deleting a goal asks first, then removes it', async ({ page }) => {
  await seed(page)
  await page.getByTestId('goal-card-trip').hover()
  await page.getByTestId('goal-delete-trip').click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('Delete “Year-end trip”?')
  await page.getByTestId('delete-goal-confirm').click()
  await expect(page.getByTestId('goal-card-trip')).toHaveCount(0)
  await expect(page.getByTestId('goals-summary')).toContainText('across 4 goals')
  await expect(page.getByRole('heading', { level: 2, name: 'Goals' })).toBeFocused()
})

test('a goal is created from "New goal" and survives a reload', async ({ page }) => {
  await page.goto('/goals')
  await page.getByTestId('goals-new').click()
  const form = page.getByRole('dialog', { name: 'New goal' })
  await expect(form.getByTestId('goal-name')).toBeFocused()
  await form.getByTestId('goal-name').fill('Year-end trip')
  await form.getByTestId('goal-target').fill('9000')
  await form.getByTestId('goal-deadline-month').click()
  await page.getByRole('option', { name: 'Nov' }).click()
  await form.getByRole('button', { name: 'plane' }).click()
  await page.getByTestId('goal-form-save').click()

  await expect(form).toHaveCount(0)
  await expect(page.getByTestId('toast')).toContainText('Goal created')
  const card = page.locator('[data-testid^="goal-card-"]')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Year-end trip')
  await expect(card).toContainText('Deadline · November 2026')

  await page.reload()
  await expect(page.locator('[data-testid^="goal-card-"]')).toContainText('of R$9,000.00')
})

test('the form refuses a past deadline and an empty target', async ({ page }) => {
  await page.goto('/goals')
  await page.getByTestId('goals-new').click()
  const form = page.getByRole('dialog', { name: 'New goal' })
  await form.getByTestId('goal-name').fill('Late')
  await form.getByTestId('goal-deadline-month').click()
  await page.getByRole('option', { name: 'Jun' }).click()
  await page.getByTestId('goal-form-save').click()

  await expect(form).toContainText('Enter how much the goal needs.')
  await expect(form).toContainText('The deadline cannot be before Jul 2026.')
  await expect(form.getByTestId('goal-target')).toBeFocused()
})

test('an overdue goal gets a new deadline from "Change deadline"', async ({ page }) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Change deadline' }).click()
  const form = page.getByRole('dialog', { name: 'Edit goal' })
  await expect(form.getByTestId('goal-deadline-month')).toBeFocused()
  await form.getByTestId('goal-deadline-month').click()
  await page.getByRole('option', { name: 'Dec' }).click()
  await page.getByTestId('goal-form-save').click()

  await expect(course).not.toHaveAttribute('data-status', 'overdue')
  await expect(course).toContainText('Deadline · December 2026')
  await expect(course.getByRole('heading', { name: 'Language course' })).toBeFocused()
  await expect(page.getByTestId('toast')).toContainText('Goal updated')
})

test('completing a goal can be undone from its toast', async ({ page }) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Mark as done' }).click()
  await expect(course).toHaveAttribute('data-status', 'completed')
  await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click()
  await expect(course).toHaveAttribute('data-status', 'overdue')
})

test('a contribution completes a goal and survives a reload', async ({ page }) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Save', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Save for “Language course”' })
  await expect(form).toContainText('R$1,200.00 of R$3,000.00 · R$1,800.00 to go')
  await expect(form.getByTestId('contribution-amount')).toBeFocused()

  await form.getByTestId('contribution-complete').click()
  await expect(form.getByTestId('contribution-amount')).toHaveValue('1,800.00')
  await form.getByTestId('contribution-location').fill('Savings account')
  await form.getByTestId('contribution-yield').fill('100% CDI')
  await page.getByTestId('contribution-save').click()

  await expect(form).toHaveCount(0)
  await expect(page.getByTestId('toast')).toContainText(
    'R$1,800.00 saved into “Language course” · Savings account',
  )
  await expect(course).toHaveAttribute('data-status', 'reached')
  await expect(course.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)

  await page.reload()
  await expect(page.getByTestId('goal-card-course')).toHaveAttribute('data-status', 'reached')
})

test('the next contribution starts on the last place and its yield', async ({ page }) => {
  await seed(page)
  const reserve = page.getByTestId('goal-card-reserve')
  await reserve.getByRole('button', { name: 'Save', exact: true }).click()
  let form = page.getByRole('dialog', { name: 'Save for “Emergency fund”' })
  await form.getByTestId('contribution-amount').fill('100')
  await form.getByTestId('contribution-location').fill('Treasury')
  await form.getByTestId('contribution-yield').fill('10.5% a year')
  await page.getByTestId('contribution-save').click()
  await expect(form).toHaveCount(0)

  await reserve.getByRole('button', { name: 'Save', exact: true }).click()
  form = page.getByRole('dialog', { name: 'Save for “Emergency fund”' })
  await expect(form.getByTestId('contribution-location')).toHaveValue('Treasury')
  await expect(form.getByTestId('contribution-yield')).toHaveValue('10.5% a year')
  await page.getByTestId('contribution-save').click()
  await expect(form).toContainText('Enter how much to save.')
})

test('a contribution shows up in its month, under Savings, with its place', async ({ page }) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Save', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Save for “Language course”' })
  await form.getByTestId('contribution-amount').fill('250')
  await form.getByTestId('contribution-location').fill('Savings account')
  await page.getByTestId('contribution-save').click()
  await expect(form).toHaveCount(0)

  await page.goto('/months/2026-07')
  const savings = page.getByTestId('monthly-view-savings')
  await expect(savings.getByRole('heading', { name: 'Savings' })).toBeVisible()
  await expect(savings).toContainText('Language course')
  await expect(savings).toContainText('Jul 16 · Savings account')
  await expect(page.getByTestId('monthly-view-empty')).toHaveCount(0)
})

test('a goal opens its history at its own address, and closing keeps the screen', async ({
  page,
}) => {
  await seed(page)
  await page.getByTestId('goals-view-list').click()
  const row = page.getByTestId('goal-row-reserve')
  await row.hover()
  const info = row.getByRole('button', { name: 'History of Emergency fund' })
  await info.click()

  const history = page.getByRole('dialog', { name: 'Movements · Emergency fund' })
  await expect(history).toContainText('2 contributions · R$15,600.00 saved')
  await expect(history.getByTestId('goal-history-movement')).toHaveCount(2)
  await expect(history.getByTestId('goal-history-place')).toHaveText('No place givenR$15,600.00')
  await expect(page).toHaveURL(/\/goals\/reserve$/)

  await page.keyboard.press('Escape')
  await expect(history).toHaveCount(0)
  await expect(page).toHaveURL(/\/goals$/)
  await expect(info).toBeFocused()
  await expect(page.getByTestId('goals-list')).toHaveAttribute('data-view', 'list')

  // Closing went back a step, so Back leaves /goals rather than reopening it.
  await page.goBack()
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('a linked history survives a reload, and a completed goal is reactivated from it', async ({
  page,
}) => {
  await seed(page)
  const course = page.getByTestId('goal-card-course')
  await course.getByRole('button', { name: 'Mark as done' }).click()
  await expect(course).toHaveAttribute('data-status', 'completed')

  await page.goto('/goals/course')
  const history = page.getByRole('dialog', { name: 'Movements · Language course' })
  await expect(history).toContainText('1 contribution · R$1,200.00 saved')

  await history.getByTestId('goal-history-reactivate').click()
  await expect(history).toHaveCount(0)
  await expect(page).toHaveURL(/\/goals$/)
  await expect(page.getByTestId('toast')).toContainText('“Language course” is back in progress')
  await expect(page.getByTestId('goal-card-course')).toHaveAttribute('data-status', 'overdue')
})

test('a link to a goal that does not exist lands on the goals', async ({ page }) => {
  await seed(page)
  await page.goto('/goals/nowhere')
  await expect(page).toHaveURL(/\/goals$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

for (const [name, scale] of [
  ['thousands', 1],
  ['millions', 100],
  ['tens of millions', 1000],
] as const) {
  test(`${name} in dollars stay inside a 360px screen`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 })
    await page.addInitScript(() =>
      localStorage.setItem(
        'nagi-settings',
        JSON.stringify({ state: { locale: 'pt-BR', currency: 'USD' }, version: 0 }),
      ),
    )
    await seed(page, scale)
    await expect(page.getByTestId('goals-summary')).toContainText('US$')

    for (const view of ['cards', 'list']) {
      await page.getByTestId(`goals-view-${view}`).click()
      await expect(page.getByTestId('goals-list')).toHaveAttribute('data-view', view)
      const escaped = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '[data-testid="goals-summary"], [data-testid^="goal-card-"], [data-testid^="goal-row-"]',
          ),
        ].flatMap((box) => {
          const style = getComputedStyle(box)
          const edge = box.getBoundingClientRect().right - parseFloat(style.paddingRight)
          return [...box.querySelectorAll('span')]
            .filter((text) => text.getBoundingClientRect().right > edge + 1)
            .map((text) => text.textContent)
        }),
      )
      expect(escaped).toEqual([])
    }
  })
}
