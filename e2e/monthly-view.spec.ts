/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'

/**
 * /months/$month — card #154's exit criteria: a single entry's create, edit
 * and delete, and a monthly rule replicated across months, edited and
 * deleted for one month or from a month onwards.
 *
 * The clock is pinned to 16 March 2026: the router serves months up to the
 * horizon, December of the current year, so every month below stays
 * reachable whatever day the suite runs on. Most tests reach a month by URL,
 * so each load first waits for the ledger's last write to land in IndexedDB;
 * the month selector has its own test.
 */

const TODAY = new Date(2026, 2, 16, 10, 0)

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY)
})

/**
 * Waits for the ledger's pending write. idb-keyval keeps everything in one
 * object store, and a read transaction on it queues behind any write already
 * open, so when the read completes the write has landed.
 */
async function settleWrites(page: Page) {
  if (!page.url().startsWith('http')) return
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('keyval-store')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction('keyval', 'readonly')
          tx.objectStore('keyval').count()
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
  )
}

async function gotoMonth(page: Page, month: string) {
  await settleWrites(page)
  await page.goto(`/months/${month}`)
  await expect(page.getByTestId('monthly-view')).toHaveAttribute('data-month', month)
}

type NewEntry = {
  type: 'Income' | 'Expense'
  amount: string
  category: string
  name: string
  monthly?: boolean
}

async function createEntry(page: Page, entry: NewEntry) {
  await page.getByTestId('entry-new').click()
  const form = page.getByTestId('entry-form')
  await form.getByTestId('entry-type').getByText(entry.type, { exact: true }).click()
  await form.getByTestId('entry-amount').fill(entry.amount)
  await form.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: entry.category, exact: true }).click()
  await form.getByTestId('entry-name').fill(entry.name)
  if (entry.monthly) {
    await form.getByTestId('entry-repeat').getByText('Every month', { exact: true }).click()
  }
  await form.getByTestId('entry-form-save').click()
  await expect(form).toBeHidden()
}

/**
 * A row's info, edit or delete. On a fine pointer the actions are a strip the
 * row's hover reveals, so the row is hovered first, as a mouse would.
 */
async function rowAction(page: Page, action: 'Details of' | 'Edit' | 'Delete', name: string) {
  const button = page.getByRole('button', { name: `${action} ${name}` })
  await page.locator('[data-slot="list-row"]', { has: button }).hover()
  await button.click()
}

async function editAmount(page: Page, name: string, amount: string) {
  await rowAction(page, 'Edit', name)
  const form = page.getByTestId('entry-form')
  await form.getByTestId('entry-amount').fill(amount)
  await form.getByTestId('entry-form-save').click()
}

/** A Despesas group on the screen — `fixed`, `variable` or `card` (`ExpenseGroupKind`). */
const group = (page: Page, kind: string) => page.getByTestId(`month-group-${kind}`)

/** Unfolds Cartão / Parcelas, which the anchor draws folded, so its rows take a click. */
async function unfoldCardGroup(page: Page) {
  const head = group(page, 'card').getByRole('button').first()
  await expect(head).toHaveAttribute('aria-expanded', 'false')
  await head.click()
  await expect(head).toHaveAttribute('aria-expanded', 'true')
  // The body grows over the motion table's duration; a row hovered mid-way
  // slides out from under the pointer, and its actions hide again.
  const body = page.locator(`[id="${await head.getAttribute('aria-controls')}"]`)
  await body.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
  )
}

test('creates, edits and deletes a single entry', async ({ page }) => {
  await gotoMonth(page, '2026-03')
  await expect(page.getByTestId('monthly-view-empty')).toBeVisible()

  await createEntry(page, {
    type: 'Expense',
    amount: '512.30',
    category: 'Groceries',
    name: 'Monthly groceries',
  })
  const groceries = group(page, 'variable')
  await expect(groceries).toContainText('Monthly groceries')
  await expect(groceries.getByRole('button').first()).toContainText('(1)')
  await expect(groceries.getByRole('button').first()).toContainText('512.30')

  await editAmount(page, 'Monthly groceries', '600.00')
  await expect(page.getByTestId('entry-form')).toBeHidden()
  await expect(groceries.getByRole('button').first()).toContainText('600.00')

  // A single entry stays in its own month.
  await gotoMonth(page, '2026-04')
  await expect(page.getByTestId('monthly-view-empty')).toBeVisible()
  await gotoMonth(page, '2026-03')

  await rowAction(page, 'Delete', 'Monthly groceries')
  await page.getByTestId('entry-delete-confirm').click()
  await expect(page.getByTestId('monthly-view-empty')).toBeVisible()
  // The row that had the focus is gone.
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeFocused()
})

test('the month selector moves the URL, by list on desktop and by arrow below 960px', async ({
  page,
}) => {
  await gotoMonth(page, '2026-03')
  await page.getByTestId('month-select-trigger').click()
  await page.getByRole('option', { name: 'July' }).click()
  await expect(page).toHaveURL(/\/months\/2026-07$/)
  await expect(page.getByTestId('monthly-view')).toHaveAttribute('data-month', '2026-07')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page).toHaveURL(/\/months\/2026-08$/)
  await expect(page.getByTestId('month-select-compact-trigger')).toHaveText('August')
})

test('below 960px the month selector sits in the app header and New entry is a FAB', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await gotoMonth(page, '2026-03')

  await expect(page.getByTestId('app-header').getByTestId('month-select-compact')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Profile' })).toBeVisible()
  // Both copies are in the DOM; the stylesheet shows one.
  await expect(page.getByTestId('month-select')).toHaveCount(1)
  await expect(page.getByTestId('month-select')).toBeHidden()
  await expect(page.getByTestId('entry-new')).toBeHidden()
  // The empty month offers its own button, and no FAB beside it.
  await expect(page.getByTestId('entry-new-fab')).toHaveCount(0)

  await page.setViewportSize({ width: 1280, height: 800 })
  await createEntry(page, { type: 'Expense', amount: '50', category: 'Groceries', name: 'Bread' })
  const fab = page.getByTestId('entry-new-fab')
  await expect(page.getByTestId('month-select')).toBeVisible()
  await expect(fab).toBeHidden()

  await page.setViewportSize({ width: 360, height: 740 })
  const fabBox = await fab.boundingBox()
  const barBox = await page.getByTestId('tab-bar').boundingBox()
  expect(fabBox!.y + fabBox!.height).toBeLessThan(barBox!.y)
  await fab.click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('the app header has no month selector outside the monthly view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/dashboard')
  await expect(page.getByTestId('app-header')).toBeVisible()
  await expect(page.getByTestId('month-select-compact')).toHaveCount(0)
})

test('the month summary takes in, spends and leaves what the columns list', async ({ page }) => {
  await gotoMonth(page, '2026-03')
  await createEntry(page, { type: 'Income', amount: '9400', category: 'Salary', name: 'Salary' })
  await createEntry(page, {
    type: 'Expense',
    amount: '6260',
    category: 'Groceries',
    name: 'Market',
  })

  const summary = page.getByTestId('month-summary')
  await expect(summary.getByTestId('month-summary-income')).toContainText('R$9,400.00')
  await expect(summary.getByTestId('month-summary-expenses')).toContainText('R$6,260.00')
  const balance = summary.getByTestId('month-summary-net-balance')
  await expect(balance).toContainText('R$3,140.00')
  await expect(balance).toHaveAttribute('data-sign', 'positive')

  await editAmount(page, 'Market', '10000')
  await expect(balance).toContainText('-R$600.00')
  await expect(balance).toHaveAttribute('data-sign', 'negative')
})

test('a card bill typed as a total is counted once, and survives a reload', async ({ page }) => {
  await page.goto('/cards')
  await page.getByTestId('card-new').click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Nubank')
  await page.getByRole('button', { name: 'Create card' }).click()
  await gotoMonth(page, '2026-03')

  // An empty month offers the bill beside the new entry.
  await page.getByTestId('card-bill-new').click()
  const form = page.getByTestId('card-bill-form')
  await form.getByTestId('card-bill-total').fill('10000')
  await form.getByTestId('card-bill-save').click()
  await expect(form).toBeHidden()

  const spent = page.getByTestId('month-summary-expenses')
  await expect(spent).toContainText('R$10,000.00')

  await page.getByTestId('entry-new').click()
  const entry = page.getByTestId('entry-form')
  await entry.getByTestId('entry-type').getByText('Expense', { exact: true }).click()
  await entry.getByTestId('entry-amount').fill('6000')
  await entry.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Groceries', exact: true }).click()
  await entry.getByTestId('entry-name').fill('Course')
  await entry.getByRole('button', { name: 'Add details' }).click()
  await entry.getByTestId('entry-card').click()
  await page.getByRole('option', { name: 'Nubank', exact: true }).click()
  await entry.getByTestId('entry-form-save').click()
  await expect(entry).toBeHidden()

  await settleWrites(page)
  await page.reload()
  await expect(spent).toContainText('R$10,000.00')
  await unfoldCardGroup(page)
  await expect(group(page, 'card')).toContainText('R$4,000.00')

  await rowAction(page, 'Edit', 'Bill — other, Nubank')
  await form.getByTestId('card-bill-total').fill('100')
  await expect(form.getByTestId('card-bill-known')).toContainText('looks too low')
  await form.getByTestId('card-bill-save').click()
  await expect(spent).toContainText('R$6,000.00')
})

test('the month summary moves from atop the columns to a rail beside them at 1200px', async ({
  page,
}) => {
  await gotoMonth(page, '2026-03')
  await createEntry(page, { type: 'Expense', amount: '50', category: 'Groceries', name: 'Bread' })
  const boxes = async () => {
    const summary = await page.getByTestId('month-summary').boundingBox()
    const column = await page.getByTestId('monthly-view-expense').boundingBox()
    return { summary: summary!, column: column! }
  }

  await page.setViewportSize({ width: 1199, height: 800 })
  await expect(async () => {
    const { summary, column } = await boxes()
    expect(summary.y + summary.height).toBeLessThanOrEqual(column.y)
  }).toPass()

  await page.setViewportSize({ width: 1200, height: 800 })
  await expect(async () => {
    const { summary, column } = await boxes()
    expect(summary.x).toBeGreaterThanOrEqual(column.x + column.width)
    expect(summary.y).toBeLessThan(column.y + column.height)
  }).toPass()
})

test('where the money went follows the columns below 1200px and joins the rail from there', async ({
  page,
}) => {
  await gotoMonth(page, '2026-03')
  await createEntry(page, { type: 'Expense', amount: '50', category: 'Groceries', name: 'Bread' })
  await createEntry(page, { type: 'Expense', amount: '200', category: 'Health', name: 'Dentist' })
  const card = page.getByTestId('spending-breakdown')
  await expect(card.getByTestId('spending-bar')).toHaveText([/^Health.*200/, /^Groceries.*50/])

  for (const width of [390, 1199]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(async () => {
      const summary = await page.getByTestId('month-summary').boundingBox()
      const box = await card.boundingBox()
      for (const kind of ['income', 'expense', 'savings']) {
        const column = await page.getByTestId(`monthly-view-${kind}`).boundingBox()
        expect(box!.y).toBeGreaterThanOrEqual(column!.y + column!.height)
      }
      expect([box!.x, box!.width]).toEqual([summary!.x, summary!.width])
    }).toPass()
  }

  await page.setViewportSize({ width: 1200, height: 800 })
  await expect(async () => {
    const summary = await page.getByTestId('month-summary').boundingBox()
    const box = await card.boundingBox()
    expect(box!.x).toBe(summary!.x)
    // The anchor's 16px between the rail's two cards.
    expect(Math.round(box!.y - (summary!.y + summary!.height))).toBe(16)
  }).toPass()
})

test.describe('a monthly rule', () => {
  test.beforeEach(async ({ page }) => {
    await gotoMonth(page, '2026-03')
    await createEntry(page, {
      type: 'Expense',
      amount: '2400',
      category: 'Housing',
      name: 'Rent',
      monthly: true,
    })
    await expect(group(page, 'fixed')).toContainText('Rent')
  })

  test('replicates into the months after it, not before', async ({ page }) => {
    for (const month of ['2026-04', '2026-07', '2026-12']) {
      await gotoMonth(page, month)
      await expect(group(page, 'fixed')).toContainText('Rent')
      await expect(group(page, 'fixed')).toContainText('2,400.00')
    }
    await gotoMonth(page, '2026-02')
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()
  })

  test('“Only <month>” changes that month alone, and Restore puts it back', async ({ page }) => {
    await gotoMonth(page, '2026-05')
    await editAmount(page, 'Rent', '2550')
    await page.getByTestId('entry-scope').getByRole('button', { name: 'Only May' }).click()
    await expect(group(page, 'fixed')).toContainText('2,550.00')

    for (const month of ['2026-04', '2026-06']) {
      await gotoMonth(page, month)
      await expect(group(page, 'fixed')).toContainText('2,400.00')
    }

    // Listed under the rule's differing months from any month of it.
    await rowAction(page, 'Details of', 'Rent')
    await expect(page.getByTestId('entry-info-month-2026-05')).toContainText('May 2026')
    await page.keyboard.press('Escape')

    await gotoMonth(page, '2026-05')
    await rowAction(page, 'Details of', 'Rent')
    const panel = page.getByTestId('entry-info')
    const may = panel.getByTestId('entry-info-month-2026-05')
    await expect(may).toContainText('May 2026')
    await expect(may).toContainText('2,550.00')
    await expect(may).toContainText('The rule says')

    await panel.getByRole('button', { name: 'Restore May 2026' }).click()
    await expect(panel.getByTestId('entry-info-differing')).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(group(page, 'fixed')).toContainText('2,400.00')

    await gotoMonth(page, '2026-05')
    await expect(group(page, 'fixed')).toContainText('2,400.00')
  })

  test('“<month> onwards” changes that month and the later ones only', async ({ page }) => {
    await gotoMonth(page, '2026-06')
    await editAmount(page, 'Rent', '2600')
    await page.getByTestId('entry-scope').getByRole('button', { name: 'June onwards' }).click()
    await expect(group(page, 'fixed')).toContainText('2,600.00')

    await gotoMonth(page, '2026-09')
    await expect(group(page, 'fixed')).toContainText('2,600.00')
    for (const month of ['2026-05', '2026-03']) {
      await gotoMonth(page, month)
      await expect(group(page, 'fixed')).toContainText('2,400.00')
    }
  })

  test('deleting “Only <month>” skips it, and Undo brings it back', async ({ page }) => {
    await gotoMonth(page, '2026-08')
    await rowAction(page, 'Delete', 'Rent')
    await page.getByTestId('entry-delete-month').click()
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()

    await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click()
    await expect(group(page, 'fixed')).toContainText('Rent')

    await rowAction(page, 'Delete', 'Rent')
    await page.getByTestId('entry-delete-month').click()
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()

    await gotoMonth(page, '2026-07')
    await expect(group(page, 'fixed')).toContainText('Rent')
    await rowAction(page, 'Details of', 'Rent')
    await expect(page.getByTestId('entry-info-month-2026-08')).toContainText('Skipped')
  })

  test('deleting “<month> onwards” ends the rule before that month', async ({ page }) => {
    await gotoMonth(page, '2026-10')
    await rowAction(page, 'Delete', 'Rent')
    await page.getByTestId('entry-delete-onwards').click()
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()

    await gotoMonth(page, '2026-11')
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()
    await gotoMonth(page, '2026-09')
    await expect(group(page, 'fixed')).toContainText('Rent')
  })
})

test.describe('Add details — card and note', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/cards')
    await page.getByTestId('card-new').click()
    await page.getByTestId('card-name').fill('Nubank')
    await page.getByTestId('card-form-submit').click()
    await expect(page.getByTestId('cards-screen')).toContainText('Nubank')
    await gotoMonth(page, '2026-03')
  })

  async function openDetails(page: Page) {
    await page.getByTestId('entry-details-toggle').click()
    await expect(page.getByTestId('entry-details-toggle')).toHaveText('Hide details')
  }

  async function pickCard(page: Page, card: string) {
    await page.getByTestId('entry-form').getByRole('combobox', { name: 'Card' }).click()
    await page.getByRole('option', { name: card, exact: true }).click()
  }

  test('saves an expense on a card with a note, and opens it back after a reload', async ({
    page,
  }) => {
    await page.getByTestId('entry-new').click()
    const form = page.getByTestId('entry-form')
    await form.getByTestId('entry-amount').fill('200')
    await form.getByRole('combobox', { name: 'Category' }).click()
    await page.getByRole('option', { name: 'Groceries', exact: true }).click()
    await form.getByTestId('entry-name').fill('Gift')
    await expect(form.getByTestId('entry-details-summary')).toHaveText('· card, installments, note')
    await openDetails(page)
    await pickCard(page, 'Nubank')
    await form.getByTestId('entry-note').fill('For Ana')
    await form.getByTestId('entry-form-save').click()
    await expect(form).toBeHidden()
    // On a card, the row joins Cartão / Parcelas and names the card.
    await expect(group(page, 'card')).toContainText('Gift')
    await expect(group(page, 'card')).toContainText('Nubank')

    await gotoMonth(page, '2026-03')
    await unfoldCardGroup(page)
    await rowAction(page, 'Edit', 'Gift')
    await expect(form.getByTestId('entry-details-summary')).toHaveText('· Nubank · with a note')
    await openDetails(page)
    await expect(form.getByTestId('entry-note')).toHaveValue('For Ana')
  })

  test('“Only <month>” takes a rule’s card away in that month alone', async ({ page }) => {
    await createEntry(page, {
      type: 'Expense',
      amount: '99',
      category: 'Housing',
      name: 'Phone',
      monthly: true,
    })
    await rowAction(page, 'Edit', 'Phone')
    const form = page.getByTestId('entry-form')
    await openDetails(page)
    await pickCard(page, 'Nubank')
    await form.getByTestId('entry-form-save').click()
    await expect(form).toBeHidden()

    await gotoMonth(page, '2026-05')
    await unfoldCardGroup(page)
    await rowAction(page, 'Edit', 'Phone')
    await openDetails(page)
    await pickCard(page, 'No card')
    await form.getByTestId('entry-form-save').click()
    await page.getByTestId('entry-scope').getByRole('button', { name: 'Only May' }).click()
    await expect(form).toBeHidden()
    // Off the card in May, the rule's month is Fixed again.
    await expect(group(page, 'fixed')).toContainText('Phone')
    await expect(group(page, 'card')).toBeHidden()

    await gotoMonth(page, '2026-05')
    await rowAction(page, 'Edit', 'Phone')
    await expect(form.getByTestId('entry-details-summary')).toHaveText('· card, note')
    await page.keyboard.press('Escape')

    for (const month of ['2026-04', '2026-06']) {
      await gotoMonth(page, month)
      await unfoldCardGroup(page)
      await rowAction(page, 'Edit', 'Phone')
      await expect(form.getByTestId('entry-details-summary')).toHaveText('· Nubank')
      await page.keyboard.press('Escape')
      await expect(group(page, 'card')).toContainText('Phone')
    }
  })
  test('Parcelado saves a plan whose months are rows, edited and deleted as a whole', async ({
    page,
  }) => {
    // February is already past on 16 March: the plan starts there.
    await gotoMonth(page, '2026-02')
    await page.getByTestId('entry-new').click()
    const form = page.getByTestId('entry-form')
    await form.getByTestId('entry-amount').fill('300')
    await form.getByRole('combobox', { name: 'Category' }).click()
    await page.getByRole('option', { name: 'Groceries', exact: true }).click()
    await form.getByTestId('entry-name').fill('Laptop')
    await openDetails(page)
    await pickCard(page, 'Nubank')
    await form.getByTestId('entry-payment').getByText('In installments', { exact: true }).click()
    await form.getByRole('combobox', { name: 'Installments' }).click()
    await page.getByRole('option', { name: '3×', exact: true }).click()
    await expect(form.getByLabel('Installment amount')).toBeVisible()
    await expect(form.getByTestId('entry-installment-hint')).toHaveText(
      '3 × R$300.00 = R$900.00. Last in Apr 2026.',
    )
    await form.getByTestId('entry-form-save').click()
    await expect(form).toBeHidden()

    for (const [month, badge] of [
      ['2026-02', '1/3'],
      ['2026-03', '2/3'],
      ['2026-04', '3/3'],
    ] as const) {
      await gotoMonth(page, month)
      await unfoldCardGroup(page)
      await expect(group(page, 'card')).toContainText('Laptop')
      await expect(group(page, 'card')).toContainText(badge)
      // Each instalment is the month's spending, in the summary's one total.
      await expect(page.getByTestId('month-summary-expenses')).toContainText('R$300.00')
      await expect(page.getByTestId('spending-bar')).toHaveText([/^Installments.*300/])
    }
    await gotoMonth(page, '2026-05')
    await expect(page.getByTestId('monthly-view-empty')).toBeVisible()

    // A new name saves straight away; a new amount warns about February first.
    await gotoMonth(page, '2026-03')
    await unfoldCardGroup(page)
    await rowAction(page, 'Edit', 'Laptop')
    await form.getByTestId('entry-name').fill('Notebook')
    await form.getByTestId('entry-form-save').click()
    await expect(form).toBeHidden()
    await rowAction(page, 'Edit', 'Notebook')
    await form.getByTestId('entry-amount').fill('250')
    await form.getByTestId('entry-form-save').click()
    const warning = page.getByTestId('entry-installment-past')
    await expect(warning).toContainText('Change all 3 installments?')
    await warning.getByTestId('entry-installment-past-save').click()
    await expect(form).toBeHidden()

    await gotoMonth(page, '2026-02')
    await unfoldCardGroup(page)
    await expect(group(page, 'card')).toContainText('R$250.00')

    await rowAction(page, 'Delete', 'Notebook')
    await page.getByTestId('entry-delete-confirm').click()
    for (const month of ['2026-02', '2026-04']) {
      await gotoMonth(page, month)
      await expect(page.getByTestId('monthly-view-empty')).toBeVisible()
    }
  })
})

test('an edit of an entry another tab deleted closes and says so', async ({ page, context }) => {
  await gotoMonth(page, '2026-03')
  await createEntry(page, {
    type: 'Expense',
    amount: '80',
    category: 'Groceries',
    name: 'Market',
  })
  await settleWrites(page)
  const other = await context.newPage()
  await other.clock.setFixedTime(TODAY)
  await gotoMonth(other, '2026-03')

  await rowAction(page, 'Edit', 'Market')
  await page.getByTestId('entry-name').fill('Market run')

  await rowAction(other, 'Delete', 'Market')
  await other.getByTestId('entry-delete-confirm').click()
  await expect(page.getByText('Market', { exact: true })).toHaveCount(0)

  await page.getByTestId('entry-form-save').click()
  await expect(page.getByTestId('entry-form')).toHaveCount(0)
  await expect(page.getByTestId('toast')).toContainText(
    'This item was changed or removed in another tab',
  )
  await expect(page.getByText('Market run')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Monthly view', level: 2 })).toBeFocused()
})

test('on a phone, a chosen card another tab deleted is shown in error', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await other.clock.setFixedTime(TODAY)
  await other.goto('/cards')
  for (const name of ['Nubank', 'Master']) {
    await other.getByTestId('card-new').click()
    await other.getByTestId('card-name').fill(name)
    await other.getByTestId('card-form-submit').click()
    await expect(other.getByTestId('card-form-submit')).toHaveCount(0)
  }
  await settleWrites(other)

  await page.setViewportSize({ width: 375, height: 667 })
  await gotoMonth(page, '2026-03')
  await page.getByTestId('entry-new-empty').click()
  await page.getByTestId('entry-amount').fill('80')
  await page.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Groceries' }).click()
  await page.getByTestId('entry-name').fill('Market')
  await page.getByTestId('entry-details-toggle').click()
  await page.getByTestId('entry-card').click()
  await page.getByRole('option', { name: 'Nubank' }).click()
  await page.getByTestId('entry-details-toggle').click()

  await other.getByRole('button', { name: 'Delete Nubank' }).click()
  await other.getByTestId('delete-card-confirm').click()
  await expect(page.getByTestId('entry-details-summary')).not.toContainText('Nubank')

  await page.getByTestId('entry-form-save-compact').click()
  await expect(page.getByTestId('entry-card')).toBeFocused()
  await expect(
    page.getByText('This card was removed in another tab. Choose another.'),
  ).toBeInViewport({ ratio: 0.9 })
})
