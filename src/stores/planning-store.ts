import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { reassignInstallmentsCategory } from '@/domain/categories'
import { reassignInstallmentsCard } from '@/domain/creditCards'
import type { CardId, CategoryId, Goal, Installment } from '@/domain/entities'
import { newId, type Uuid } from '@/domain/ids'
import {
  applyInstallmentChanges,
  type InstallmentChanges,
  type InstallmentDraft,
} from '@/domain/installments'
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
  /** "Parcelado" in the entry form: a new installment plan. */
  createInstallment: (draft: InstallmentDraft) => Installment
  /** An edit made from any of a plan's months — it applies to the whole plan. */
  updateInstallment: (id: Uuid, changes: InstallmentChanges) => void
  /** Deleting a plan's month deletes the plan, every month with it. */
  deleteInstallment: (id: Uuid) => void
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

      createInstallment: (draft) => {
        const installment: Installment = { ...draft, id: newId() }
        set((state) => {
          state.installments.push(installment)
        })
        return installment
      },

      updateInstallment: (id, changes) => {
        set((state) => {
          state.installments = state.installments.map((installment) =>
            installment.id === id ? applyInstallmentChanges(installment, changes) : installment,
          )
        })
      },

      deleteInstallment: (id) => {
        set((state) => {
          state.installments = state.installments.filter((installment) => installment.id !== id)
        })
      },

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
