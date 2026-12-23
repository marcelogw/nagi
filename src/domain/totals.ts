import type { Income } from './entities'
import { rowFields, type BillRow, type ExpenseRow, type MonthRow, type StoredEntry } from './ledger'
import { subtract, sum, type Cents } from './money'
import type { SavingsRow } from './monthly-view'

/**
 * A month's totals — the one place a month is summed (P-21). Everything that
 * shows or compares what a month took in, spent or put away reads these, so a
 * summary and a comparison can never disagree over which rows count.
 *
 * Each total sums the rows the monthly view lists for the month: stored
 * entries, the rules' occurrences and, for expenses, every installment plan's
 * month. A card's bill counts once: its instalments and entries each at their
 * own amount, plus the remainder of the typed total (`domain/card-bills.ts`).
 */

/** The sum of any of a month's rows — a whole kind or one group of a column — each at the amount its row shows. */
export function rowsTotal<T extends StoredEntry>(rows: readonly (MonthRow<T> | BillRow)[]): Cents {
  return sum(rows.map((row) => rowFields(row).amount))
}

/** What came in during a month: "Entrou". */
export function monthIncomeTotal(rows: readonly MonthRow<Income>[]): Cents {
  return rowsTotal(rows)
}

/** What a month spent, card bills and installments included: "Saiu". */
export function monthExpenseTotal(rows: readonly ExpenseRow[]): Cents {
  return rowsTotal(rows)
}

/**
 * What a month put away: "Guardou". Forecast contributions count with the
 * confirmed ones, as the Guardou column lists both.
 */
export function monthSavingsTotal(rows: readonly SavingsRow[]): Cents {
  return rowsTotal(rows)
}

/** "Resumo do mês": the cascade Entrou − Saiu − Guardou = Sobrou, the net balance. */
export type MonthSummary = {
  income: Cents
  expenses: Cents
  savings: Cents
  /** `income − expenses − savings`; below zero when the month spent and saved more than came in. */
  netBalance: Cents
}

/** A month's summary from the rows its three columns list. */
export function monthSummary(rows: {
  income: readonly MonthRow<Income>[]
  expense: readonly ExpenseRow[]
  savings: readonly SavingsRow[]
}): MonthSummary {
  const income = monthIncomeTotal(rows.income)
  const expenses = monthExpenseTotal(rows.expense)
  const savings = monthSavingsTotal(rows.savings)
  return { income, expenses, savings, netBalance: subtract(subtract(income, expenses), savings) }
}
