import { del, get, keys, set } from 'idb-keyval'
import { SYSTEM_CATEGORY_IDS } from '@/domain/entities'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Timestamp } from '@/domain/date'
import type { CardId, Goal, Installment } from '@/domain/entities'
import { CardNotFoundError } from '@/domain/creditCards'
import { GoalNotFoundError, InvalidGoalTargetError, PastGoalDeadlineError } from '@/domain/goals'
import { makeSavingsEntry } from '@/domain/testing/fixtures'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { useCatalogStore } from './catalog-store'
import { useLedgerStore } from './ledger-store'
import { PLANNING_STORAGE_KEY, usePlanningStore } from './planning-store'

describe('usePlanningStore', () => {
  beforeEach(async () => {
    usePlanningStore.setState({
      installments: [],
      goals: [],
    })
    const allKeys = await keys()
    for (const k of allKeys) {
      await del(k)
    }
  })

  it('initializes with empty installments and goals arrays', () => {
    const state = usePlanningStore.getState()
    expect(state.installments).toEqual([])
    expect(state.goals).toEqual([])
  })

  it('updates state via setState correctly and persists to IndexedDB', async () => {
    const sampleInstallment: Installment = {
      id: '33333333-3333-4333-8333-333333333333' as Uuid,
      name: 'Laptop',
      cardId: 'card-1' as CardId,
      categoryId: SYSTEM_CATEGORY_IDS.expense,
      day: 1,
      totalInstallments: 10,
      amountPerInstallment: 50000 as Cents,
      startMonth: '2026-01' as Month,
    }

    const sampleGoal: Goal = {
      id: '44444444-4444-4444-8444-444444444444' as Uuid,
      name: 'Emergency Fund',
      icon: 'shield',
      // check-patterns-ignore-next-line
      color: '#00ffff',
      targetAmount: 1000000 as Cents,
      status: 'active',
      createdAt: '2026-08-05T14:30:00.000Z' as Timestamp,
    }

    usePlanningStore.setState({
      installments: [sampleInstallment],
      goals: [sampleGoal],
    })

    const state = usePlanningStore.getState()
    expect(state.installments).toEqual([sampleInstallment])
    expect(state.goals).toEqual([sampleGoal])

    // Wait briefly for async IndexedDB write
    await new Promise((resolve) => setTimeout(resolve, 50))

    const rawStored = await get(PLANNING_STORAGE_KEY)
    expect(rawStored).toBeDefined()
    const parsed = typeof rawStored === 'string' ? JSON.parse(rawStored) : rawStored
    expect(parsed.version).toBe(2)
    expect(parsed.state.goals).toEqual([sampleGoal])
  })

  it('rehydrates state from IndexedDB end-to-end', async () => {
    const sampleGoal: Goal = {
      id: '55555555-5555-4555-8555-555555555555' as Uuid,
      name: 'Vacation',
      icon: 'plane',
      // check-patterns-ignore-next-line
      color: '#ffff00',
      targetAmount: 500000 as Cents,
      status: 'active',
      createdAt: '2026-08-05T14:30:00.000Z' as Timestamp,
    }

    const payload = JSON.stringify({
      state: {
        installments: [],
        goals: [sampleGoal],
      },
      version: 1,
    })

    await set(PLANNING_STORAGE_KEY, payload)

    await usePlanningStore.persist.rehydrate()

    expect(usePlanningStore.getState().goals).toEqual([sampleGoal])
  })

  describe('installment plans', () => {
    const draft = {
      name: 'Laptop',
      cardId: 'nubank' as CardId,
      categoryId: SYSTEM_CATEGORY_IDS.expense,
      day: 10,
      totalInstallments: 12,
      amountPerInstallment: 20000 as Cents,
      startMonth: '2026-12' as Month,
      description: 'gift',
    }

    beforeEach(() => {
      useCatalogStore.setState({
        creditCards: [
          { id: draft.cardId, name: 'Nubank', color: 'brand-ink', limit: null, order: 0 },
        ],
      })
    })

    it('refuses a plan on a card that no longer exists, new or edited', () => {
      const cardId = 'gone' as CardId
      expect(() => usePlanningStore.getState().createInstallment({ ...draft, cardId })).toThrow(
        CardNotFoundError,
      )
      const created = usePlanningStore.getState().createInstallment(draft)
      expect(() => usePlanningStore.getState().updateInstallment(created.id, { cardId })).toThrow(
        CardNotFoundError,
      )
      expect(usePlanningStore.getState().installments).toEqual([created])
    })

    it('creates a plan with a fresh id, then edits and deletes it as a whole', () => {
      const store = usePlanningStore.getState()
      const created = store.createInstallment(draft)
      expect(usePlanningStore.getState().installments).toEqual([created])
      expect(created).toEqual({ ...draft, id: created.id })

      usePlanningStore.getState().updateInstallment(created.id, {
        totalInstallments: 10,
        description: undefined,
      })
      const [edited] = usePlanningStore.getState().installments
      expect(edited?.totalInstallments).toBe(10)
      expect(edited && 'description' in edited).toBe(false)

      usePlanningStore.getState().deleteInstallment(created.id)
      expect(usePlanningStore.getState().installments).toEqual([])
    })
  })

  describe('reassignCard', () => {
    it('reassigns every installment on fromId to toId', () => {
      const installment: Installment = {
        id: '66666666-6666-4666-8666-666666666666' as Uuid,
        name: 'Laptop',
        cardId: 'nubank' as CardId,
        categoryId: SYSTEM_CATEGORY_IDS.expense,
        day: 1,
        totalInstallments: 6,
        amountPerInstallment: 50000 as Cents,
        startMonth: '2026-01' as Month,
      }
      usePlanningStore.setState({ installments: [installment], goals: [] })

      usePlanningStore.getState().reassignCard('nubank' as CardId, 'itau' as CardId)

      expect(usePlanningStore.getState().installments[0]?.cardId).toBe('itau')
    })
  })

  describe('goals', () => {
    const draft = {
      name: 'Trip',
      icon: 'plane',
      color: 'brand-ink',
      targetAmount: 500000 as Cents,
      deadline: '2026-12' as Month,
    } as const
    const store = () => usePlanningStore.getState()

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 6, 15))
      useLedgerStore.setState({ savingsEntries: {} })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('creates an active goal', () => {
      const goal = store().createGoal(draft)

      expect(store().goals).toEqual([goal])
      expect(goal).toMatchObject({ ...draft, status: 'active' })
      expect(goal).not.toHaveProperty('completedAt')
    })

    it('refuses a deadline before the current month and writes nothing', () => {
      expect(() => store().createGoal({ ...draft, deadline: '2026-06' as Month })).toThrow(
        PastGoalDeadlineError,
      )
      expect(store().goals).toEqual([])
    })

    it('updates a goal', () => {
      const goal = store().createGoal(draft)

      store().updateGoal(goal.id, { name: 'Japan', deadline: undefined })

      const { deadline: _deadline, ...rest } = goal
      expect(store().goals).toEqual([{ ...rest, name: 'Japan' }])
    })

    it('completes and reactivates a goal, keeping completedAt only while completed', () => {
      const goal = store().createGoal(draft)

      store().completeGoal(goal.id)
      expect(store().goals[0]).toMatchObject({ status: 'completed' })
      expect(store().goals[0]?.completedAt).toBeDefined()

      store().reactivateGoal(goal.id)
      expect(store().goals[0]).toEqual(goal)
    })

    it('deletes a goal and keeps its savings entries, unlinked', () => {
      const goal = store().createGoal(draft)
      const keep = store().createGoal({ ...draft, name: 'Car' })
      const linked = makeSavingsEntry({ id: 'linked' as Uuid, goalId: goal.id })
      const other = makeSavingsEntry({ id: 'other' as Uuid, goalId: keep.id })
      useLedgerStore.setState({ savingsEntries: { [linked.month]: [linked, other] } })

      store().deleteGoal(goal.id)

      expect(store().goals).toEqual([keep])
      const { goalId: _goalId, ...unlinked } = linked
      expect(useLedgerStore.getState().savingsEntries).toEqual({
        [linked.month]: [unlinked, other],
      })
    })

    it('deletes a goal with no savings entries without writing the ledger', () => {
      const goal = store().createGoal(draft)
      const before = useLedgerStore.getState().savingsEntries

      store().deleteGoal(goal.id)

      expect(store().goals).toEqual([])
      expect(useLedgerStore.getState().savingsEntries).toBe(before)
    })

    it('refuses an invalid target on update and changes nothing', () => {
      const goal = store().createGoal(draft)

      expect(() => store().updateGoal(goal.id, { targetAmount: 0 as Cents })).toThrow(
        InvalidGoalTargetError,
      )
      expect(store().goals).toEqual([goal])
    })

    it('throws GoalNotFoundError for an unknown goal and changes nothing', () => {
      const goal = store().createGoal(draft)
      const missing = 'missing' as Uuid

      expect(() => store().updateGoal(missing, { name: 'x' })).toThrow(GoalNotFoundError)
      expect(() => store().completeGoal(missing)).toThrow(GoalNotFoundError)
      expect(() => store().reactivateGoal(missing)).toThrow(GoalNotFoundError)
      expect(() => store().deleteGoal(missing)).toThrow(GoalNotFoundError)
      expect(store().goals).toEqual([goal])
    })
  })
})
