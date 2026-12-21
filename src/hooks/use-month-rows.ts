import { useMemo } from 'react'
import type { SavingsEntry } from '@/domain/entities'
import { monthRows, type MonthRow } from '@/domain/ledger'
import { effectiveHorizon, type Month } from '@/domain/month'
import { savingsRows } from '@/domain/monthly-view'
import {
  ENTRY_COLLECTION,
  useLedgerStore,
  type EntryKind,
  type EntryOf,
} from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'

/**
 * A month's income or expense rows — stored entries, the rules' occurrences
 * and, for expenses, the installment plans' months — each once, in date order (`domain/ledger.ts`, `monthRows`). Derived state:
 * memoised on the slices it reads, so a screen re-renders only when one
 * of them changes, and nothing is sorted or joined in JSX.
 *
 * Read against the effective horizon, as the router's month guard is: the
 * stored one can lag behind this December.
 */
export function useMonthRows<K extends EntryKind>(kind: K, month: Month): MonthRow<EntryOf<K>>[] {
  const entries = useLedgerStore((state) => state[ENTRY_COLLECTION[kind]][month]) as
    EntryOf<K>[] | undefined
  const rules = useLedgerStore((state) => state.recurrences)
  const horizon = useLedgerStore((state) => state.horizon)
  const installments = usePlanningStore((state) => state.installments)
  return useMemo(
    () => monthRows(entries, rules, kind, month, effectiveHorizon(horizon), installments),
    [entries, rules, kind, month, horizon, installments],
  )
}

/**
 * A month's savings entries as the Guardou column's rows, in date order
 * (`domain/monthly-view.ts`, `savingsRows`). Memoised on the month's bucket
 * alone — nothing else produces a savings row.
 */
export function useMonthSavingsRows(month: Month): MonthRow<SavingsEntry>[] {
  const entries = useLedgerStore((state) => state.savingsEntries[month])
  return useMemo(() => savingsRows(entries), [entries])
}
