import { describe, expect, it } from 'vitest'
import type { CardId, Expense, Income } from './entities'
import { monthRows } from './ledger'
import type { Cents } from './money'
import type { Month } from './month'
import { savingsRows } from './monthly-view'
import { monthExpenseTotal, monthIncomeTotal, monthSavingsTotal, monthSummary } from './totals'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from './testing/fixtures'
import type { Uuid } from './ids'

const AUGUST = '2026-08' as Month
const HORIZON = '2026-12' as Month
const cents = (value: number) => value as Cents

/** August with a R$ 1,000 rent rule and a laptop plan in its second month. */
const expenseRows = (entries: Expense[]) =>
  monthRows(entries, [makeRecurrence({ kind: 'expense' })], 'expense', AUGUST, HORIZON, [
    makeInstallment({ amountPerInstallment: cents(20000), startMonth: '2026-07' as Month }),
  ])

describe('monthExpenseTotal', () => {
  it('sums stored expenses, rule occurrences and installment months alike', () => {
    const rows = expenseRows([
      makeExpense({ amount: cents(2500) }),
      makeExpense({ id: 'expense-2' as Uuid, amount: cents(4000), cardId: 'card-1' as CardId }),
    ])
    // 25 + 40 (on a card, counted once) + 1000 rent + 200 instalment 2/12.
    expect(monthExpenseTotal(rows)).toBe(126500)
  })

  it('is zero for a month with nothing in it', () => {
    expect(monthExpenseTotal([])).toBe(0)
  })

  it('counts an installment plan only in the months it runs', () => {
    const plan = makeInstallment({
      amountPerInstallment: cents(20000),
      totalInstallments: 2,
      startMonth: '2026-06' as Month,
    })
    expect(monthExpenseTotal(monthRows<Expense>([], [], 'expense', AUGUST, HORIZON, [plan]))).toBe(
      0,
    )
    expect(
      monthExpenseTotal(monthRows<Expense>([], [], 'expense', '2026-07' as Month, HORIZON, [plan])),
    ).toBe(20000)
  })
})

describe('monthIncomeTotal', () => {
  it('sums stored income and income rules', () => {
    const rows = monthRows<Income>(
      [makeIncome({ amount: cents(300000) })],
      [
        makeRecurrence({
          kind: 'income',
          template: {
            name: 'Rent out',
            day: 3,
            amount: cents(50000),
            categoryId: makeIncome().categoryId,
          },
        }),
      ],
      'income',
      AUGUST,
      HORIZON,
    )
    expect(monthIncomeTotal(rows)).toBe(350000)
  })
})

describe('monthSavingsTotal', () => {
  it('counts confirmed and forecast contributions alike', () => {
    const rows = savingsRows([
      makeSavingsEntry({ amount: cents(10000), confirmed: true }),
      makeSavingsEntry({ id: 'savings-2' as Uuid, amount: cents(5000), confirmed: false }),
    ])
    expect(monthSavingsTotal(rows)).toBe(15000)
  })
})

describe('monthSummary', () => {
  it('leaves income − expenses − savings', () => {
    const summary = monthSummary({
      income: monthRows<Income>(
        [makeIncome({ amount: cents(940000) })],
        [],
        'income',
        AUGUST,
        HORIZON,
      ),
      expense: monthRows<Expense>(
        [makeExpense({ amount: cents(626000) })],
        [],
        'expense',
        AUGUST,
        HORIZON,
      ),
      savings: savingsRows([makeSavingsEntry({ amount: cents(200000) })]),
    })
    expect(summary).toEqual({
      income: 940000,
      expenses: 626000,
      savings: 200000,
      netBalance: 114000,
    })
  })

  it('goes below zero when the month spent and saved more than came in', () => {
    const summary = monthSummary({
      income: monthRows<Income>(
        [makeIncome({ amount: cents(1000) })],
        [],
        'income',
        AUGUST,
        HORIZON,
      ),
      expense: monthRows<Expense>(
        [makeExpense({ amount: cents(1500) })],
        [],
        'expense',
        AUGUST,
        HORIZON,
      ),
      savings: savingsRows([makeSavingsEntry({ amount: cents(200) })]),
    })
    expect(summary.netBalance).toBe(-700)
  })

  it('leaves exactly zero when all that came in was spent or saved', () => {
    const summary = monthSummary({
      income: monthRows<Income>(
        [makeIncome({ amount: cents(1700) })],
        [],
        'income',
        AUGUST,
        HORIZON,
      ),
      expense: monthRows<Expense>(
        [makeExpense({ amount: cents(1500) })],
        [],
        'expense',
        AUGUST,
        HORIZON,
      ),
      savings: savingsRows([makeSavingsEntry({ amount: cents(200) })]),
    })
    expect(summary.netBalance).toBe(0)
  })

  it('is all zeros for an empty month', () => {
    expect(monthSummary({ income: [], expense: [], savings: [] })).toEqual({
      income: 0,
      expenses: 0,
      savings: 0,
      netBalance: 0,
    })
  })
})
