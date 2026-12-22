import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  averageExpenses,
  categoryAverages,
  categoryDistribution,
  DISTRIBUTION_LINES,
  fixedAndVariable,
  latestChange,
  monthlyChange,
  monthlySummaries,
  savingsRate,
  unspent,
  windowMonths,
  windowSummary,
  type MonthColumns,
} from './analytics'
import type { CardId, Category, CategoryId, Expense, Income, Installment } from './entities'
import type { Uuid } from './ids'
import { monthRows, type MonthRow } from './ledger'
import { sum, type Cents } from './money'
import { currentMonth, type Month } from './month'
import { savingsRows } from './monthly-view'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from './testing/fixtures'
import { monthExpenseTotal, type MonthSummary } from './totals'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const HORIZON = m('2026-12')
const HOUSING = 'housing' as CategoryId
const FOOD = 'food' as CategoryId

const category = (id: string, order: number): Category => ({
  id: id as CategoryId,
  type: 'expense',
  color: 'x',
  icon: null,
  isSystem: false,
  order,
})
const CATALOGUE = [category('housing', 0), category('food', 1)]

const RENT = makeRecurrence({
  startMonth: m('2026-01'),
  template: { name: 'Rent', day: 5, amount: cents(100000), categoryId: HOUSING },
})

const spent = (amount: number, categoryId: CategoryId = FOOD): Expense =>
  makeExpense({ id: `${categoryId}-${amount}` as Uuid, amount: cents(amount), categoryId })

const expenseRows = (
  month: string,
  entries: Expense[],
  { rent = false, plans = [] }: { rent?: boolean; plans?: Installment[] } = {},
): MonthRow<Expense>[] =>
  monthRows(entries, rent ? [RENT] : [], 'expense', m(month), HORIZON, plans)

const columns = (
  month: string,
  {
    income = 0,
    expense = [],
    savings = 0,
  }: { income?: number; expense?: MonthRow<Expense>[]; savings?: number },
): MonthColumns => ({
  month: m(month),
  income: monthRows<Income>(
    income === 0 ? [] : [makeIncome({ amount: cents(income) })],
    [],
    'income',
    m(month),
    HORIZON,
  ),
  expense,
  savings: savingsRows(savings === 0 ? [] : [makeSavingsEntry({ amount: cents(savings) })]),
})

const summary = (income: number, expenses: number, savings: number): MonthSummary => ({
  income: cents(income),
  expenses: cents(expenses),
  savings: cents(savings),
  netBalance: cents(income - expenses - savings),
})

describe('windowMonths', () => {
  const LONG_AGO = m('2020-01')

  it.each([
    ['two-months', '2026-07', 2],
    ['quarter', '2026-06', 3],
    ['half-year', '2026-03', 6],
    ['year', '2025-09', 12],
  ] as const)('%s ends at the given month and starts at %s', (window, start, length) => {
    const months = windowMonths(window, m('2026-08'), LONG_AGO)
    expect(months).toHaveLength(length)
    expect(months[0]).toBe(start)
    expect(months.at(-1)).toBe('2026-08')
  })

  it('starts at the first month with data when the window reaches further back', () => {
    expect(windowMonths('year', m('2026-08'), m('2026-06'))).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
    ])
  })

  it('is the single month when that is all there is', () => {
    expect(windowMonths('half-year', m('2026-08'), m('2026-08'))).toEqual(['2026-08'])
  })

  it('keeps the current month when the first data is still ahead', () => {
    expect(windowMonths('quarter', m('2026-08'), m('2026-10'))).toEqual(['2026-08'])
  })

  describe('from the clock', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('still ends in December late on New Year’s Eve in São Paulo', () => {
      // 23:30 in São Paulo, already January in UTC.
      vi.setSystemTime(Date.UTC(2027, 0, 1, 2, 30))
      expect(windowMonths('two-months', currentMonth(), LONG_AGO)).toEqual(['2026-11', '2026-12'])
    })

    it('crosses into the previous year in January', () => {
      vi.setSystemTime(Date.UTC(2027, 0, 1, 3, 30))
      expect(windowMonths('quarter', currentMonth(), LONG_AGO)).toEqual([
        '2026-11',
        '2026-12',
        '2027-01',
      ])
    })
  })
})

describe('monthlySummaries', () => {
  it('sums each month on its own, in the order given', () => {
    const plan = makeInstallment({
      startMonth: m('2026-07'),
      totalInstallments: 2,
      amountPerInstallment: cents(20000),
    })
    const months = [
      columns('2026-07', {
        income: 500000,
        expense: expenseRows('2026-07', [], { rent: true, plans: [plan] }),
        savings: 50000,
      }),
      columns('2026-08', { expense: expenseRows('2026-08', [spent(2500)], { plans: [plan] }) }),
    ]
    expect(monthlySummaries(months)).toEqual([
      { month: '2026-07', ...summary(500000, 120000, 50000) },
      { month: '2026-08', ...summary(0, 22500, 0) },
    ])
  })

  it('is empty for no months', () => {
    expect(monthlySummaries([])).toEqual([])
  })
})

describe('windowSummary', () => {
  it('adds each total up, a month below zero included', () => {
    expect(windowSummary([summary(1000, 600, 100), summary(500, 700, 50)])).toEqual({
      income: 1500,
      expenses: 1300,
      savings: 150,
      netBalance: 50,
    })
  })

  it('is all zeros for no months', () => {
    expect(windowSummary([])).toEqual(summary(0, 0, 0))
  })
})

describe('unspent', () => {
  it('is income less expenses, wherever the rest went', () => {
    expect(unspent(summary(500_000, 300_000, 120_000))).toBe(200_000)
    expect(unspent(summary(100_000, 300_000, 50_000))).toBe(-200_000)
  })
})

describe('averageExpenses', () => {
  it('divides by every month, one with no expense included', () => {
    expect(averageExpenses([summary(0, 900, 0), summary(0, 0, 0), summary(0, 300, 0)])).toBe(400)
  })

  it('rounds to a whole cent', () => {
    expect(averageExpenses([summary(0, 100, 0), summary(0, 0, 0), summary(0, 100, 0)])).toBe(67)
  })

  it('is the month itself for a single month, and zero for none', () => {
    expect(averageExpenses([summary(0, 900, 0)])).toBe(900)
    expect(averageExpenses([])).toBe(0)
  })
})

describe('savingsRate', () => {
  it('is what was saved against what came in', () => {
    expect(savingsRate(summary(1000, 0, 200))).toBe(0.2)
    expect(savingsRate(summary(1000, 0, 0))).toBe(0)
  })

  it('passes 1 when more was saved than came in', () => {
    expect(savingsRate(summary(1000, 0, 1500))).toBe(1.5)
  })

  it('is null with no income, whatever was saved', () => {
    expect(savingsRate(summary(0, 0, 0))).toBeNull()
    expect(savingsRate(summary(0, 0, 200))).toBeNull()
  })
})

describe('monthlyChange', () => {
  it('measures a rise and a fall against the previous month', () => {
    expect(monthlyChange(cents(1100), cents(1000))).toEqual({ difference: 100, ratio: 0.1 })
    expect(monthlyChange(cents(750), cents(1000))).toEqual({ difference: -250, ratio: -0.25 })
    expect(monthlyChange(cents(0), cents(1000))).toEqual({ difference: -1000, ratio: -1 })
  })

  it('takes zero as a baseline: no change from zero to zero, no percentage from zero to more', () => {
    expect(monthlyChange(cents(0), cents(0))).toEqual({ difference: 0, ratio: 0 })
    expect(monthlyChange(cents(500), cents(0))).toEqual({ difference: 500, ratio: null })
  })

  it('reads climbing out of the negative as a rise', () => {
    expect(monthlyChange(cents(500), cents(-1000))).toEqual({ difference: 1500, ratio: 1.5 })
    expect(monthlyChange(cents(-2000), cents(-1000))).toEqual({ difference: -1000, ratio: -1 })
  })
})

describe('latestChange', () => {
  it('reports 0% between two identical months with installments', () => {
    const plan = makeInstallment({ startMonth: m('2026-07'), amountPerInstallment: cents(20000) })
    const month = (value: string) =>
      columns(value, {
        income: 500000,
        expense: expenseRows(value, [spent(2500)], { rent: true, plans: [plan] }),
        savings: 50000,
      })
    const unchanged = { difference: 0, ratio: 0 }
    expect(latestChange(monthlySummaries([month('2026-07'), month('2026-08')]))).toEqual({
      income: unchanged,
      expenses: unchanged,
      savings: unchanged,
      netBalance: unchanged,
    })
  })

  it('compares the last two months only, each total on its own', () => {
    expect(
      latestChange([summary(9999, 9999, 9999), summary(1000, 400, 100), summary(1500, 200, 100)]),
    ).toEqual({
      income: { difference: 500, ratio: 0.5 },
      expenses: { difference: -200, ratio: -0.5 },
      savings: { difference: 0, ratio: 0 },
      netBalance: { difference: 700, ratio: 1.4 },
    })
  })

  it('is null with one month or none', () => {
    expect(latestChange([summary(1000, 0, 0)])).toBeNull()
    expect(latestChange([])).toBeNull()
  })
})

describe('fixedAndVariable', () => {
  it('counts a rule as fixed, and entries and installments as variable', () => {
    const rows = expenseRows('2026-08', [spent(2500), spent(4000, HOUSING)], {
      rent: true,
      plans: [makeInstallment({ amountPerInstallment: cents(20000) })],
    })
    expect(fixedAndVariable(rows)).toEqual({ fixed: 100000, variable: 26500 })
  })

  it('keeps a rule paid by card fixed', () => {
    const phone = makeRecurrence({
      template: { ...RENT.template, amount: cents(6000), cardId: 'card-1' as CardId },
    })
    const rows = monthRows<Expense>([], [phone], 'expense', m('2026-08'), HORIZON)
    expect(fixedAndVariable(rows)).toEqual({ fixed: 6000, variable: 0 })
  })

  it('is zero on both sides with no expenses', () => {
    expect(fixedAndVariable([])).toEqual({ fixed: 0, variable: 0 })
  })
})

describe('categoryDistribution', () => {
  it('adds a category up across months, with the installments in a line of their own', () => {
    const plan = makeInstallment({
      startMonth: m('2026-07'),
      amountPerInstallment: cents(10000),
      categoryId: FOOD,
    })
    const rows = [
      ...expenseRows('2026-07', [spent(30000)], { plans: [plan] }),
      ...expenseRows('2026-08', [spent(50000), spent(100000, HOUSING)], { plans: [plan] }),
    ]
    expect(categoryDistribution(rows, CATALOGUE, 2)).toEqual([
      { kind: 'category', categoryId: HOUSING, total: 100000, average: 50000, share: 0.5 },
      { kind: 'category', categoryId: FOOD, total: 80000, average: 40000, share: 0.4 },
      { kind: 'installment', total: 20000, average: 10000, share: 0.1 },
    ])
  })

  it('adds everything after the largest lines into one rest line', () => {
    const ids = Array.from({ length: DISTRIBUTION_LINES + 2 }, (_, i) => `category-${i}`)
    const rows = expenseRows(
      '2026-08',
      ids.map((id, i) => spent((i + 1) * 100, id as CategoryId)),
    )
    const lines = categoryDistribution(rows, ids.map(category), 7)
    expect(lines).toHaveLength(7)
    // The two smallest, 1.00 + 2.00, averaged together: 300 / 7.
    expect(lines.at(-1)).toMatchObject({ kind: 'rest', total: 300, average: 43 })
    expect(sum(lines.map((line) => line.total))).toBe(monthExpenseTotal(rows))
    expect(lines.reduce((acc, line) => acc + line.share, 0)).toBeCloseTo(1)
  })

  it('has no rest line when every category fits', () => {
    const ids = Array.from({ length: DISTRIBUTION_LINES }, (_, i) => `category-${i}`)
    const rows = expenseRows(
      '2026-08',
      ids.map((id) => spent(100, id as CategoryId)),
    )
    const lines = categoryDistribution(rows, ids.map(category), 1)
    expect(lines.map((line) => line.kind)).toEqual(ids.map(() => 'category'))
  })

  it('folds installments into the rest when every named line is larger', () => {
    const ids = Array.from({ length: DISTRIBUTION_LINES }, (_, i) => `category-${i}`)
    const rows = expenseRows(
      '2026-08',
      ids.map((id) => spent(5000, id as CategoryId)),
      { plans: [makeInstallment({ amountPerInstallment: cents(1000) })] },
    )
    const lines = categoryDistribution(rows, ids.map(category), 1)
    expect(lines.some((line) => line.kind === 'installment')).toBe(false)
    expect(lines.at(-1)).toMatchObject({ kind: 'rest', total: 1000 })
  })

  it('is empty with no expenses', () => {
    expect(categoryDistribution([], CATALOGUE, 2)).toEqual([])
  })
})

describe('categoryAverages', () => {
  it('divides every line by the same months, not by those it appears in', () => {
    const plan = makeInstallment({
      startMonth: m('2026-08'),
      amountPerInstallment: cents(3000),
    })
    const rows = [
      ...expenseRows('2026-06', []),
      ...expenseRows('2026-07', [spent(6000, HOUSING)]),
      ...expenseRows('2026-08', [spent(9000, HOUSING), spent(100)], { plans: [plan] }),
    ]
    expect(categoryAverages(rows, CATALOGUE, 3)).toEqual([
      { kind: 'category', categoryId: HOUSING, average: 5000 },
      { kind: 'installment', average: 1000 },
      { kind: 'category', categoryId: FOOD, average: 33 },
    ])
  })

  it('is empty with no expenses', () => {
    expect(categoryAverages([], CATALOGUE, 3)).toEqual([])
  })
})
