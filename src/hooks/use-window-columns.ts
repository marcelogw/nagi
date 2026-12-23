import { useMemo } from 'react'
import { withBillRemainders } from '@/domain/card-bills'
import { windowMonths, type AnalyticsWindow, type MonthColumns } from '@/domain/analytics'
import { firstMonthWithRows, monthRows } from '@/domain/ledger'
import { diffMonths, effectiveHorizon, type Month } from '@/domain/month'
import { savingsRows } from '@/domain/monthly-view'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'

/**
 * The rows of every month in `window`, oldest first, ending at `end` — what
 * the functions of `domain/analytics.ts` take. Each month is derived exactly as
 * `useMonthRows` and `useMonthExpenseRows` derive it for the monthly view, so the two screens add up the
 * same rows.
 *
 * Empty when nothing has a row up to `end`: a ledger with nothing in it, or one
 * whose first entry is still to come. Months inside the window with no rows are
 * kept, because a month of spending nothing is a month.
 */
export function useWindowColumns(window: AnalyticsWindow, end: Month): MonthColumns[] {
  const incomes = useLedgerStore((state) => state.incomes)
  const expenses = useLedgerStore((state) => state.expenses)
  const savingsEntries = useLedgerStore((state) => state.savingsEntries)
  const cardBills = useLedgerStore((state) => state.cardBills)
  const rules = useLedgerStore((state) => state.recurrences)
  const storedHorizon = useLedgerStore((state) => state.horizon)
  const installments = usePlanningStore((state) => state.installments)

  return useMemo(() => {
    const first = firstMonthWithRows(
      [incomes, expenses, savingsEntries, cardBills],
      rules,
      installments,
    )
    if (first === null || diffMonths(first, end) < 0) return []
    const horizon = effectiveHorizon(storedHorizon)
    return windowMonths(window, end, first).map((month) => ({
      month,
      income: monthRows(incomes[month], rules, 'income', month, horizon),
      expense: withBillRemainders(
        monthRows(expenses[month], rules, 'expense', month, horizon, installments),
        cardBills[month],
      ),
      savings: savingsRows(savingsEntries[month]),
    }))
  }, [
    window,
    end,
    incomes,
    expenses,
    savingsEntries,
    cardBills,
    rules,
    storedHorizon,
    installments,
  ])
}
