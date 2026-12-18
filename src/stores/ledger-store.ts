import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { reassignEntriesCategory, reassignRecurrencesCategory } from '@/domain/categories'
import { reassignEntriesCard, reassignRecurrencesCard } from '@/domain/creditCards'
import type {
  CardId,
  CategoryId,
  Expense,
  Income,
  Recurrence,
  SavingsEntry,
} from '@/domain/entities'
import { lastMonthOfYear, type Month } from '@/domain/month'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { LEDGER_MIGRATIONS } from '@/persistence/migrations'
import { createAdapterStorage } from '@/persistence/storage-adapter'
import { trackHydration } from './hydration'

export const LEDGER_STORAGE_KEY = 'nagi-ledger'

/**
 * Bumped to 2 by EPIC-005: a required category on every entry, and the horizon.
 * Bumped to 3 by #149: a recurrence template's day, and no `Expense.kind`.
 */
export const LEDGER_STORE_VERSION = 3

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type LedgerData = {
  incomes: Record<Month, Income[]>
  expenses: Record<Month, Expense[]>
  savingsEntries: Record<Month, SavingsEntry[]>
  recurrences: Recurrence[]
  /**
   * How far ahead the app derives and navigates. A recurrence is one rule with
   * occurrences derived per month and can be open-ended, so without a bound
   * "the total for this tag" is an unbounded sum.
   *
   * Ledger state, not a setting: `settings-store` persists to localStorage and
   * is absent from the snapshot, and a horizon outside the backup means a
   * restore silently changes what every open rule expands into — the same data
   * yielding a different set of rows. It is domain state that happens to be
   * user-adjustable.
   */
  horizon: Month
}

export type LedgerState = LedgerData & {
  /** Reassigns every entry and recurrence reference from `fromId` to `toId` — used when a category is deleted. */
  reassignCategory: (fromId: CategoryId, toId: CategoryId) => void
  /** The same, for a card — used when a credit card is deleted, alongside `planning-store.reassignCard`. */
  reassignCard: (fromId: CardId, toId: CardId) => void
}

export const useLedgerStore = create<LedgerState>()(
  persist(
    immer<LedgerState>((set) => ({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      recurrences: [],
      // A fresh install looks to the end of the current year; the user moves it
      // forward deliberately from there.
      horizon: lastMonthOfYear(),

      reassignCategory: (fromId, toId) => {
        set((state) => {
          // All four collections, not just expenses: income and savings
          // entries each carry a required category, so skipping either leaves
          // it on an id the deletion just removed (invariant 3).
          state.incomes = reassignEntriesCategory(state.incomes, fromId, toId)
          state.expenses = reassignEntriesCategory(state.expenses, fromId, toId)
          state.savingsEntries = reassignEntriesCategory(state.savingsEntries, fromId, toId)
          state.recurrences = reassignRecurrencesCategory(state.recurrences, fromId, toId)
        })
      },

      reassignCard: (fromId, toId) => {
        set((state) => {
          // Only expenses and recurrence templates hold a card id on this side
          // — income and savings are not paid by card.
          state.expenses = reassignEntriesCard(state.expenses, fromId, toId)
          state.recurrences = reassignRecurrencesCard(state.recurrences, fromId, toId)
        })
      },
    })),
    {
      name: LEDGER_STORAGE_KEY,
      storage: createAdapterStorage(indexedDbAdapter),
      onRehydrateStorage: trackHydration(LEDGER_STORAGE_KEY),
      version: LEDGER_STORE_VERSION,
      migrate: (persistedState, version) =>
        migrate({
          key: LEDGER_STORAGE_KEY,
          storedVersion: version,
          targetVersion: LEDGER_STORE_VERSION,
          state: persistedState as LedgerState,
          now: Date.now,
          adapter: indexedDbAdapter,
          migrations: LEDGER_MIGRATIONS,
        }),
    },
  ),
)
