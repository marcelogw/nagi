import type { Category, CategoryId, Expense, Income } from './entities'
import type { MonthRow } from './ledger'
import { add, subtract, sum, ZERO_CENTS, type Cents } from './money'
import { laterMonth, offset, range, type Month } from './month'
import { spendingBreakdown, type SavingsRow } from './monthly-view'
import { monthSummary, rowsTotal, type MonthSummary } from './totals'

/**
 * What the dashboard compares across months. Every function takes the rows or
 * the summaries it works on, never the store and a period, so another view can
 * pass a different selection (`docs/decisions.md`, "Analytics functions take a
 * set of entries, never a store and a period").
 *
 * No month is summed here: each one goes through `domain/totals.ts`, so the
 * dashboard and the monthly view always agree (P-21).
 */

// ------------------------------------------------------------------ window

/** The dashboard's windows, shortest first — the order its control shows them. */
export const ANALYTICS_WINDOWS = ['two-months', 'quarter', 'half-year', 'year'] as const

export type AnalyticsWindow = (typeof ANALYTICS_WINDOWS)[number]

/** The window the dashboard opens on, as `painel.card.html` draws it. */
export const DEFAULT_ANALYTICS_WINDOW: AnalyticsWindow = 'half-year'

/** Whether a value from the URL names a window. */
export function isAnalyticsWindow(value: unknown): value is AnalyticsWindow {
  return ANALYTICS_WINDOWS.some((window) => window === value)
}

const WINDOW_LENGTH: Record<AnalyticsWindow, number> = {
  'two-months': 2,
  quarter: 3,
  'half-year': 6,
  year: 12,
}

/**
 * The months of `window`, oldest first, ending at `end` and never starting
 * before `first`, the first month the ledger holds anything in. Months from
 * before the user started would count as months of spending nothing and pull
 * every average down. `end` itself is always there.
 */
export function windowMonths(window: AnalyticsWindow, end: Month, first: Month): Month[] {
  const start = laterMonth(offset(end, 1 - WINDOW_LENGTH[window]), first)
  const months = range(start, end)
  return months.length > 0 ? months : [end]
}

// --------------------------------------------------------------- summaries

/** One month's rows, as the monthly view's three columns list them. */
export type MonthColumns = {
  month: Month
  income: readonly MonthRow<Income>[]
  expense: readonly MonthRow<Expense>[]
  savings: readonly SavingsRow[]
}

/** A month and its totals — one group of bars, one point of a line. */
export type MonthlySummary = MonthSummary & { month: Month }

/** Each month's summary, in the order given. */
export function monthlySummaries(months: readonly MonthColumns[]): MonthlySummary[] {
  return months.map((columns) => ({ month: columns.month, ...monthSummary(columns) }))
}

/** The months' summaries added up. `savings` is the total saved, forecasts included. */
export function windowSummary(months: readonly MonthSummary[]): MonthSummary {
  return {
    income: sum(months.map((month) => month.income)),
    expenses: sum(months.map((month) => month.expenses)),
    savings: sum(months.map((month) => month.savings)),
    netBalance: sum(months.map((month) => month.netBalance)),
  }
}

/**
 * What came in and was not spent: put away or left over. Below zero when the
 * month spent more than came in.
 */
export function unspent({ savings, netBalance }: MonthSummary): Cents {
  return add(savings, netBalance)
}

/** `total` over `count` months, to the nearest cent; zero over no months. */
function perMonth(total: Cents, count: number): Cents {
  return count === 0 ? ZERO_CENTS : (Math.round(total / count) as Cents)
}

/** What a month spent on average. A month with no expense counts as a month. */
export function averageExpenses(months: readonly MonthSummary[]): Cents {
  return perMonth(windowSummary(months).expenses, months.length)
}

/**
 * Savings over income: 0.2 is 20%, and above 1 more was saved than came in.
 * Forecasts count as saved, as in `monthSavingsTotal`. `null` with no income,
 * where there is nothing to take a share of.
 */
export function savingsRate({
  income,
  savings,
}: Pick<MonthSummary, 'income' | 'savings'>): number | null {
  return income === 0 ? null : savings / income
}

// ------------------------------------------------------------------ change

/** How a total moved from one month to the next. */
export type MonthlyChange = {
  difference: Cents
  /**
   * The difference against the previous month: 0.1 is 10% more. `null` when
   * the previous month was zero and this one is not — a real change with no
   * percentage, so `difference` is what there is to show.
   */
  ratio: number | null
}

/**
 * The change from `previous` to `current`. A previous month of zero is a valid
 * baseline, not missing data: zero to zero is no change. The ratio is taken
 * against the size of `previous`, so a net balance that climbs out of the
 * negative reads as a rise.
 */
export function monthlyChange(current: Cents, previous: Cents): MonthlyChange {
  const difference = subtract(current, previous)
  if (difference === 0) return { difference, ratio: 0 }
  return { difference, ratio: previous === 0 ? null : difference / Math.abs(previous) }
}

/**
 * The change of each total from the month before the last to the last one, or
 * `null` when there is no month before it to compare with.
 */
export function latestChange(
  months: readonly MonthSummary[],
): Record<keyof MonthSummary, MonthlyChange> | null {
  const current = months.at(-1)
  const previous = months.at(-2)
  if (current === undefined || previous === undefined) return null
  return {
    income: monthlyChange(current.income, previous.income),
    expenses: monthlyChange(current.expenses, previous.expenses),
    savings: monthlyChange(current.savings, previous.savings),
    netBalance: monthlyChange(current.netBalance, previous.netBalance),
  }
}

// ---------------------------------------------------------------- expenses

export type FixedAndVariable = { fixed: Cents; variable: Cents }

/**
 * The expenses split in two: fixed when a rule produced the row, variable
 * otherwise (`docs/decisions.md`, "An expense is fixed when a rule produced
 * it"). Unlike the Despesas column's groups, a card is not a third kind here:
 * a rule paid by card is fixed, and an installment is variable.
 */
export function fixedAndVariable(rows: readonly MonthRow<Expense>[]): FixedAndVariable {
  return {
    fixed: rowsTotal(rows.filter((row) => row.source === 'rule')),
    variable: rowsTotal(rows.filter((row) => row.source !== 'rule')),
  }
}

/** A category's expenses, every installment together, or what the largest lines leave. */
export type DistributionLine = (
  { kind: 'category'; categoryId: CategoryId } | { kind: 'installment' } | { kind: 'rest' }
) & {
  total: Cents
  /** What the line comes to in an average month. */
  average: Cents
  /** The line against all the expenses, 0–1. The shares add up to 1. */
  share: number
}

/** How many lines the distribution names before the rest are added together. */
export const DISTRIBUTION_LINES = 6

/**
 * Where the expenses of one or more months went, largest first: the monthly
 * view's `spendingBreakdown` cut to its `DISTRIBUTION_LINES` largest lines,
 * with everything after them in one `rest` line at the end. Installments are
 * ranked like any category, so small ones can end up in `rest`. The lines add
 * up to the expenses' total.
 *
 * `monthCount` is how many months `rows` were taken from. Each average is
 * rounded once, from its line's total, `rest` included.
 */
export function categoryDistribution(
  rows: readonly MonthRow<Expense>[],
  categories: readonly Category[],
  monthCount: number,
): DistributionLine[] {
  const lines = spendingBreakdown(rows, categories)
  const total = sum(lines.map((line) => line.total))
  const rest = sum(lines.slice(DISTRIBUTION_LINES).map((line) => line.total))
  return [
    ...lines.slice(0, DISTRIBUTION_LINES),
    ...(rest > 0 ? [{ kind: 'rest' as const, total: rest }] : []),
  ].map((line) => ({
    ...line,
    average: perMonth(line.total, monthCount),
    share: line.total / total,
  }))
}

/** A line of `spendingBreakdown` with what it comes to in an average month. */
export type CategoryAverage = (
  { kind: 'category'; categoryId: CategoryId } | { kind: 'installment' }
) & {
  average: Cents
}

/**
 * What each category costs in an average month, largest first. Every line is
 * divided by the same `monthCount`, the months `rows` were taken from, and not
 * by the months the category appears in: a yearly bill of 1,200 averages 100
 * over a year. That is also what makes the lines comparable with each other
 * and with `averageExpenses`, up to a cent of rounding per line.
 */
export function categoryAverages(
  rows: readonly MonthRow<Expense>[],
  categories: readonly Category[],
  monthCount: number,
): CategoryAverage[] {
  return spendingBreakdown(rows, categories).map(({ total, share: _share, ...line }) => ({
    ...line,
    average: perMonth(total, monthCount),
  }))
}
