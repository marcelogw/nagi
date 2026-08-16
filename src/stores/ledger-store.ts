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
import type { Month } from '@/domain/month'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { createAdapterStorage } from '@/persistence/storage-adapter'

export const LEDGER_STORAGE_KEY = 'nagi-ledger'

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type LedgerData = {
  incomes: Record<Month, Income[]>
  expenses: Record<Month, Expense[]>
  savingsEntries: Record<Month, SavingsEntry[]>
  recurrences: Recurrence[]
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
      version: 1,
      migrate: (persistedState, version) =>
        migrate({
          key: LEDGER_STORAGE_KEY,
          storedVersion: version,
          targetVersion: 1,
          state: persistedState as LedgerState,
          now: Date.now,
          adapter: indexedDbAdapter,
        }),
    },
  ),
)
