import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { reassignInstallmentsCategory } from '@/domain/categories'
import { reassignInstallmentsCard } from '@/domain/creditCards'
import type { CardId, CategoryId, Goal, Installment } from '@/domain/entities'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { PLANNING_MIGRATIONS } from '@/persistence/migrations'
import { createAdapterStorage } from '@/persistence/storage-adapter'
import { trackHydration } from './hydration'

export const PLANNING_STORAGE_KEY = 'nagi-planning'

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type PlanningData = {
  installments: Installment[]
  goals: Goal[]
}

export type PlanningState = PlanningData & {
  /** Reassigns every installment on `fromId` to `toId` — used when a credit card is deleted. */
  reassignCard: (fromId: CardId, toId: CardId) => void
  /** Reassigns every installment on `fromId` to `toId` — used when a category is deleted. */
  reassignCategory: (fromId: CategoryId, toId: CategoryId) => void
}

export const usePlanningStore = create<PlanningState>()(
  persist(
    immer<PlanningState>((set) => ({
      installments: [],
      goals: [],

      reassignCard: (fromId, toId) => {
        set((state) => {
          state.installments = reassignInstallmentsCard(state.installments, fromId, toId)
        })
      },

      reassignCategory: (fromId, toId) => {
        set((state) => {
          state.installments = reassignInstallmentsCategory(state.installments, fromId, toId)
        })
      },
    })),
    {
      name: PLANNING_STORAGE_KEY,
      storage: createAdapterStorage(indexedDbAdapter),
      onRehydrateStorage: trackHydration(PLANNING_STORAGE_KEY),
      version: 2,
      migrate: (persistedState, version) =>
        migrate({
          key: PLANNING_STORAGE_KEY,
          storedVersion: version,
          targetVersion: 2,
          state: persistedState as PlanningState,
          now: Date.now,
          adapter: indexedDbAdapter,
          migrations: PLANNING_MIGRATIONS,
        }),
    },
  ),
)
