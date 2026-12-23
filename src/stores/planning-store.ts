import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { reassignInstallmentsCategory } from '@/domain/categories'
import { reassignInstallmentsCard } from '@/domain/creditCards'
import { now } from '@/domain/date'
import type { CardId, CategoryId, Goal, Installment } from '@/domain/entities'
import {
  completeGoal as completeGoalDomain,
  editGoal,
  newGoal,
  reactivateGoal as reactivateGoalDomain,
  requireGoal,
  type GoalChanges,
  type GoalDraft,
} from '@/domain/goals'
import { newId, type Uuid } from '@/domain/ids'
import {
  applyInstallmentChanges,
  InstallmentNotFoundError,
  type InstallmentChanges,
  type InstallmentDraft,
} from '@/domain/installments'
import { currentMonth } from '@/domain/month'
import { installmentReferences } from '@/domain/references'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { PLANNING_MIGRATIONS } from '@/persistence/migrations'
import { createAdapterStorage } from '@/persistence/storage-adapter'
import { trackHydration } from './hydration'
import { useLedgerStore } from './ledger-store'
import { assertNoNewDanglingReference, provideReferenceTargets } from './reference-targets'

export const PLANNING_STORAGE_KEY = 'nagi-planning'

/** Bumped to 2 for a category and a day on every installment plan. */
export const PLANNING_STORE_VERSION = 2

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type PlanningData = {
  installments: Installment[]
  goals: Goal[]
}

export type PlanningState = PlanningData & {
  /** "Parcelado" in the entry form: a new installment plan. */
  createInstallment: (draft: InstallmentDraft) => Installment
  /** An edit made from any of a plan's months — it applies to the whole plan. Returns the plan as stored. */
  updateInstallment: (id: Uuid, changes: InstallmentChanges) => Installment
  /** Deleting a plan's month deletes the plan, every month with it. */
  deleteInstallment: (id: Uuid) => void
  /** Reassigns every installment on `fromId` to `toId` — used when a credit card is deleted. */
  reassignCard: (fromId: CardId, toId: CardId) => void
  /** Reassigns every installment on `fromId` to `toId` — used when a category is deleted. */
  reassignCategory: (fromId: CategoryId, toId: CategoryId) => void

  /** A new, active goal. Refuses a target of zero or less and a deadline before the current month. */
  createGoal: (draft: GoalDraft) => Goal
  /** Edits a goal; a changed deadline may not be before the current month. `deadline: undefined` removes it. */
  updateGoal: (id: Uuid, changes: GoalChanges) => void
  /** Marks a goal done, stamping `completedAt`. */
  completeGoal: (id: Uuid) => void
  /** Makes a completed goal active again, clearing `completedAt`. */
  reactivateGoal: (id: Uuid) => void
  /** Deletes a goal. Its savings entries stay in the ledger, with the link to it taken off. */
  deleteGoal: (id: Uuid) => void
}

export const usePlanningStore = create<PlanningState>()(
  persist(
    immer<PlanningState>((set, get) => ({
      installments: [],
      goals: [],

      createInstallment: (draft) => {
        const installment: Installment = { ...draft, id: newId() }
        assertNoNewDanglingReference([], installmentReferences([installment]))
        set((state) => {
          state.installments.push(installment)
        })
        return installment
      },

      updateInstallment: (id, changes) => {
        const current = get().installments.find((installment) => installment.id === id)
        if (current === undefined) throw new InstallmentNotFoundError(id)
        const next = applyInstallmentChanges(current, changes)
        assertNoNewDanglingReference(
          installmentReferences([current]),
          installmentReferences([next]),
        )
        set((state) => {
          state.installments = state.installments.map((installment) =>
            installment.id === id ? next : installment,
          )
        })
        return next
      },

      deleteInstallment: (id) => {
        if (!get().installments.some((installment) => installment.id === id)) {
          throw new InstallmentNotFoundError(id)
        }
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

      createGoal: (draft) => {
        const goal = newGoal(draft, newId(), now(), currentMonth())
        set((state) => {
          state.goals.push(goal)
        })
        return goal
      },

      updateGoal: (id, changes) => {
        const goal = editGoal(requireGoal(get().goals, id), changes, currentMonth())
        set((state) => {
          state.goals = state.goals.map((g) => (g.id === id ? goal : g))
        })
      },

      completeGoal: (id) => {
        const goal = completeGoalDomain(requireGoal(get().goals, id), now())
        set((state) => {
          state.goals = state.goals.map((g) => (g.id === id ? goal : g))
        })
      },

      reactivateGoal: (id) => {
        const goal = reactivateGoalDomain(requireGoal(get().goals, id))
        set((state) => {
          state.goals = state.goals.map((g) => (g.id === id ? goal : g))
        })
      },

      deleteGoal: (id) => {
        requireGoal(get().goals, id)
        // The entries first: a savings entry never points at a goal that is
        // gone (invariant 9), not even between the two writes.
        useLedgerStore.getState().unlinkGoal(id)
        set((state) => {
          state.goals = state.goals.filter((g) => g.id !== id)
        })
      },
    })),
    {
      name: PLANNING_STORAGE_KEY,
      storage: createAdapterStorage(indexedDbAdapter),
      onRehydrateStorage: trackHydration(PLANNING_STORAGE_KEY),
      version: PLANNING_STORE_VERSION,
      migrate: (persistedState, version) =>
        migrate({
          key: PLANNING_STORAGE_KEY,
          storedVersion: version,
          targetVersion: PLANNING_STORE_VERSION,
          state: persistedState as PlanningState,
          now: Date.now,
          adapter: indexedDbAdapter,
          migrations: PLANNING_MIGRATIONS,
        }),
    },
  ),
)

provideReferenceTargets('planning', () => usePlanningStore.getState())
