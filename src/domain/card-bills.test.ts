import { describe, expect, it } from 'vitest'
import { categoryDistribution, monthlySummaries } from './analytics'
import {
  InvalidBillTotalError,
  isTotalTooLow,
  reassignBillsCard,
  removeBill,
  setBill,
  withBillRemainders,
} from './card-bills'
import { DEFAULT_CATEGORIES } from './categories'
import type { CardBill, CardId, Expense } from './entities'
import type { Uuid } from './ids'
import { monthRows, type BillRow } from './ledger'
import type { Cents } from './money'
import type { Month } from './month'
import { groupExpenses, spendingBreakdown } from './monthly-view'
import { makeExpense, makeInstallment, makeRecurrence } from './testing/fixtures'
import { monthExpenseTotal, monthSummary } from './totals'

const MONTH = '2026-08' as Month
const NUBANK = 'nubank' as CardId
const ITAU = 'itau' as CardId
const cents = (value: number) => value as Cents

const bill = (total: number, cardId = NUBANK): CardBill => ({
  cardId,
  month: MONTH,
  total: cents(total),
})

const expense = (id: string, amount: number, cardId?: CardId) =>
  makeExpense({
    id: id as Uuid,
    month: MONTH,
    date: '2026-08-10' as never,
    amount: cents(amount),
    ...(cardId ? { cardId } : {}),
  })

const plan = makeInstallment({
  id: 'plan' as Uuid,
  cardId: NUBANK,
  startMonth: MONTH,
  totalInstallments: 12,
  amountPerInstallment: cents(120000),
})

/** The month of the decision's example: 1,200 of instalments and a 6,000 course on the card, 50 in cash. */
const records = {
  expenses: { [MONTH]: [expense('course', 600000, NUBANK), expense('cash', 5000)] },
  recurrences: [],
  installments: [plan],
  horizon: '2026-12' as Month,
}

const rowsOf = (from: Omit<Parameters<typeof reassignBillsCard>[0], 'cardBills'>) =>
  monthRows<Expense>(
    from.expenses[MONTH],
    from.recurrences,
    'expense',
    MONTH,
    from.horizon,
    from.installments,
  )

const rows = rowsOf(records)
const remainderOf = (total: number) => withBillRemainders(rows, [bill(total)]).at(-1) as BillRow

describe('withBillRemainders', () => {
  it('counts a bill of 10,000 once: 1,200 · 6,000 · 2,800 other', () => {
    const all = withBillRemainders(rows, [bill(1000000)])

    expect(remainderOf(1000000)).toMatchObject({ known: 720000, remainder: 280000 })
    expect(monthExpenseTotal(all)).toBe(1005000)
    expect(groupExpenses(all).find(({ kind }) => kind === 'card')?.total).toBe(1000000)
  })

  it('changes nothing in a month with no total typed', () => {
    expect(withBillRemainders(rows, undefined)).toEqual(rows)
    expect(monthExpenseTotal(withBillRemainders(rows, undefined))).toBe(725000)
  })

  it('counts what is known when the total is too low, never a negative remainder', () => {
    const row = remainderOf(100000)

    expect(row.remainder).toBe(0)
    expect(isTotalTooLow(row)).toBe(true)
    expect(monthExpenseTotal(withBillRemainders(rows, [bill(100000)]))).toBe(725000)
  })

  it('is not too low when the card holds exactly the total', () => {
    expect(isTotalTooLow(remainderOf(720000))).toBe(false)
    expect(remainderOf(720000).remainder).toBe(0)
  })

  it('takes a rule paid by card as part of the bill, and another card as none of it', () => {
    const rule = makeRecurrence({
      kind: 'expense',
      startMonth: MONTH,
      template: {
        name: 'Streaming',
        day: 3,
        amount: cents(3000),
        categoryId: 'subscriptions' as never,
        cardId: NUBANK,
      },
    })
    const withRule = rowsOf({ ...records, recurrences: [rule] })
    const both = withBillRemainders(withRule, [bill(1000000), bill(40000, ITAU)])

    expect(both.filter((row) => row.source === 'bill').map(({ remainder }) => remainder)).toEqual([
      277000, 40000,
    ])
    expect(monthExpenseTotal(both)).toBe(1045000)
  })
})

describe('what reads the rows', () => {
  const all = withBillRemainders(rows, [bill(1000000)])

  it('gives the month summary and the dashboard the same total', () => {
    const columns = { income: [], expense: all, savings: [] }

    expect(monthSummary(columns).expenses).toBe(1005000)
    expect(monthlySummaries([{ month: MONTH, ...columns }])[0]?.expenses).toBe(1005000)
  })

  it('gives the remainder a spending line of its own, and the lines still add up', () => {
    const lines = spendingBreakdown(all, DEFAULT_CATEGORIES)

    expect(lines.find(({ kind }) => kind === 'bill')?.total).toBe(280000)
    expect(lines.reduce((total, line) => total + line.total, 0)).toBe(1005000)
    expect(categoryDistribution(all, DEFAULT_CATEGORIES, 1).map(({ kind }) => kind)).toContain(
      'bill',
    )
  })

  it('has no spending line for a remainder of zero', () => {
    const covered = withBillRemainders(rows, [bill(720000)])

    expect(spendingBreakdown(covered, DEFAULT_CATEGORIES).map(({ kind }) => kind)).not.toContain(
      'bill',
    )
  })
})

describe('setBill and removeBill', () => {
  it('replaces the total of the same card and month, and keeps the other card', () => {
    const bills = setBill(setBill(setBill({}, bill(100)), bill(300, ITAU)), bill(0))

    expect(bills[MONTH]).toEqual([bill(0), bill(300, ITAU)])
  })

  it('refuses a negative total and a fraction of a cent', () => {
    expect(() => setBill({}, bill(-1))).toThrow(InvalidBillTotalError)
    expect(() => setBill({}, bill(1.5))).toThrow(InvalidBillTotalError)
  })

  it('leaves no empty month behind, and the same object when there is nothing to remove', () => {
    const bills = setBill({}, bill(100))

    expect(removeBill(bills, MONTH, NUBANK)).toEqual({})
    expect(removeBill(bills, MONTH, ITAU)).toBe(bills)
  })
})

describe('reassignBillsCard', () => {
  /** The month's expenses before and after everything on Nubank moves to Itaú. */
  function totals(bills: CardBill[]) {
    const from = {
      ...records,
      expenses: { [MONTH]: [...records.expenses[MONTH]!, expense('itau', 70000, ITAU)] },
    }
    const moved = reassignBillsCard({ ...from, cardBills: { [MONTH]: bills } }, NUBANK, ITAU)
    const after = {
      ...from,
      expenses: {
        [MONTH]: from.expenses[MONTH]!.map((e) =>
          e.cardId === NUBANK ? { ...e, cardId: ITAU } : e,
        ),
      },
      installments: [{ ...plan, cardId: ITAU }],
    }
    return {
      before: monthExpenseTotal(withBillRemainders(rowsOf(from), bills)),
      after: monthExpenseTotal(withBillRemainders(rowsOf(after), moved[MONTH])),
      bills: moved[MONTH],
    }
  }

  it.each([
    ['both cards have a total', [bill(1000000), bill(90000, ITAU)], 1090000],
    ['only the deleted card has one', [bill(1000000)], 1070000],
    ['only the receiving card has one', [bill(90000, ITAU)], 810000],
    ['a total is too low', [bill(100)], 790000],
  ])('keeps the month total when %s', (_case, bills, merged) => {
    const result = totals(bills)

    expect(result.after).toBe(result.before)
    expect(result.bills).toEqual([bill(merged, ITAU)])
  })

  it('leaves a month whose bills are of other cards alone', () => {
    const others = [bill(500, 'inter' as CardId)]

    expect(totals(others).bills).toEqual(others)
  })
})
