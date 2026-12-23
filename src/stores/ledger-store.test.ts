import { del, get, keys, set } from 'idb-keyval'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SYSTEM_CATEGORY_IDS,
  type CardId,
  type CategoryId,
  type Expense,
  type Income,
  type SavingsEntry,
} from '@/domain/entities'
import { CategoryNotFoundError } from '@/domain/categories'
import { CardNotFoundError } from '@/domain/creditCards'
import { GoalNotFoundError } from '@/domain/goals'
import type { Uuid } from '@/domain/ids'
import type { IsoDate } from '@/domain/date'
import { validate } from '@/domain/invariants'
import {
  EntryNotFoundError,
  IncomeCardError,
  RecurrenceLinkError,
  RecurrenceNotFoundError,
  type EntryDraft,
  type RuleDraft,
} from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import { lastMonthOfYear, type Month } from '@/domain/month'
import { MonthOutsideRecurrenceError } from '@/domain/recurrence'
import {
  makeExpense,
  makeIncome,
  makeRecurrence,
  makeSavingsEntry,
  systemCategories,
} from '@/domain/testing/fixtures'
// Loaded with the ledger, as in the app: they hold what its entries name.
import { useCatalogStore } from './catalog-store'
import {
  LEDGER_STORAGE_KEY,
  LEDGER_STORE_VERSION,
  useLedgerStore,
  type EntryKind,
} from './ledger-store'
import { usePlanningStore } from './planning-store'

describe('useLedgerStore', () => {
  beforeEach(async () => {
    // Reset store state
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: lastMonthOfYear(),
    })
    useCatalogStore.setState({ categories: systemCategories(), creditCards: [] })
    usePlanningStore.setState({ installments: [], goals: [] })
    // Clear IndexedDB keys
    const allKeys = await keys()
    for (const k of allKeys) {
      await del(k)
    }
  })

  it('initializes with empty records and empty recurrences array without pre-populating months', () => {
    const state = useLedgerStore.getState()
    expect(state.incomes).toEqual({})
    expect(state.expenses).toEqual({})
    expect(state.savingsEntries).toEqual({})
    expect(state.recurrences).toEqual([])

    expect(Object.keys(state.incomes)).toHaveLength(0)
    expect(Object.keys(state.expenses)).toHaveLength(0)
    expect(Object.keys(state.savingsEntries)).toHaveLength(0)
  })

  it('boots with a horizon at the end of the current year, and persists it', async () => {
    vi.resetModules()
    const { useLedgerStore: freshStore } = await import('./ledger-store')

    expect(freshStore.getState().horizon).toBe(lastMonthOfYear())

    freshStore.setState({ horizon: '2027-06' as Month })
    await new Promise((resolve) => setTimeout(resolve, 50))

    const rawStored = await get(LEDGER_STORAGE_KEY)
    const parsed = typeof rawStored === 'string' ? JSON.parse(rawStored) : rawStored
    // Ledger state, not a setting: it has to be in the payload a backup reads,
    // or a restore silently changes what every open rule expands into.
    expect(parsed.state.horizon).toBe('2027-06')
  })

  it('pushes the horizon out to a later month, and never pulls it back', () => {
    useLedgerStore.setState({ horizon: '2026-12' as Month })
    useLedgerStore.getState().coverHorizon('2027-11' as Month)
    expect(useLedgerStore.getState().horizon).toBe('2027-11')
    useLedgerStore.getState().coverHorizon('2027-03' as Month)
    expect(useLedgerStore.getState().horizon).toBe('2027-11')
  })

  it('updates state via setState correctly and persists to IndexedDB', async () => {
    const sampleIncome: Income = makeIncome({
      id: '11111111-1111-4111-8111-111111111111' as Uuid,
      month: '2026-08' as Month,
    })

    useLedgerStore.setState({
      incomes: {
        ['2026-08' as Month]: [sampleIncome],
      },
    })

    const state = useLedgerStore.getState()
    expect(state.incomes['2026-08' as Month]).toEqual([sampleIncome])

    // Wait briefly for async IndexedDB write
    await new Promise((resolve) => setTimeout(resolve, 50))

    const rawStored = await get(LEDGER_STORAGE_KEY)
    expect(rawStored).toBeDefined()
    const parsed = typeof rawStored === 'string' ? JSON.parse(rawStored) : rawStored
    expect(parsed.version).toBe(LEDGER_STORE_VERSION)
    expect(parsed.state.incomes['2026-08']).toEqual([sampleIncome])
  })

  it('rehydrates state from IndexedDB end-to-end', async () => {
    const sampleIncome: Income = makeIncome({
      id: '22222222-2222-4222-8222-222222222222' as Uuid,
      month: '2026-09' as Month,
    })

    const payload = JSON.stringify({
      state: {
        incomes: {
          '2026-09': [sampleIncome],
        },
        expenses: {},
        savingsEntries: {},
        cardBills: {},
        recurrences: [],
      },
      version: LEDGER_STORE_VERSION,
    })

    await set(LEDGER_STORAGE_KEY, payload)

    await useLedgerStore.persist.rehydrate()

    expect(useLedgerStore.getState().incomes['2026-09' as Month]).toEqual([sampleIncome])
  })

  describe('reassignCategory', () => {
    it('reassigns matching expenses and recurrence references from fromId to toId', () => {
      useLedgerStore.setState({
        incomes: {},
        expenses: {
          ['2026-08' as Month]: [makeExpense({ categoryId: 'groceries' as CategoryId })],
        },
        savingsEntries: {},
        cardBills: {},
        recurrences: [
          makeRecurrence({
            template: {
              name: 'Rent',
              day: 1,
              amount: 100000 as never,
              categoryId: 'groceries' as CategoryId,
            },
          }),
        ],
      })

      useLedgerStore
        .getState()
        .reassignCategory('groceries' as CategoryId, SYSTEM_CATEGORY_IDS.expense)

      expect(useLedgerStore.getState().expenses['2026-08' as Month]?.[0]?.categoryId).toBe(
        SYSTEM_CATEGORY_IDS.expense,
      )
      expect(useLedgerStore.getState().recurrences[0]?.template.categoryId).toBe(
        SYSTEM_CATEGORY_IDS.expense,
      )
    })

    // Income and savings entries carry a required category too. Reaching only
    // expenses and recurrences left both pointing at the id just deleted.
    it('reaches incomes and savings entries, not just expenses and recurrences', () => {
      useLedgerStore.setState({
        incomes: { ['2026-08' as Month]: [makeIncome({ categoryId: 'freela' as CategoryId })] },
        expenses: {},
        savingsEntries: {
          ['2026-08' as Month]: [makeSavingsEntry({ categoryId: 'freela' as CategoryId })],
        },
        recurrences: [],
      })

      useLedgerStore.getState().reassignCategory('freela' as CategoryId, 'other-x' as CategoryId)

      expect(useLedgerStore.getState().incomes['2026-08' as Month]?.[0]?.categoryId).toBe('other-x')
      expect(useLedgerStore.getState().savingsEntries['2026-08' as Month]?.[0]?.categoryId).toBe(
        'other-x',
      )
    })
  })

  describe('reassignCard', () => {
    it('reassigns expenses and recurrence templates charged to the deleted card', () => {
      useLedgerStore.setState({
        incomes: {},
        expenses: { ['2026-08' as Month]: [makeExpense({ cardId: 'nubank' as CardId })] },
        savingsEntries: {},
        cardBills: {},
        recurrences: [
          makeRecurrence({
            template: {
              name: 'Streaming',
              day: 1,
              amount: 1500 as never,
              categoryId: SYSTEM_CATEGORY_IDS.expense,
              cardId: 'nubank' as CardId,
            },
          }),
        ],
      })

      useLedgerStore.getState().reassignCard('nubank' as CardId, 'itau' as CardId, [])

      expect(useLedgerStore.getState().expenses['2026-08' as Month]?.[0]?.cardId).toBe('itau')
      expect(useLedgerStore.getState().recurrences[0]?.template.cardId).toBe('itau')
    })

    it('leaves an expense on another card, and one on no card, untouched', () => {
      useLedgerStore.setState({
        incomes: {},
        expenses: {
          ['2026-08' as Month]: [
            makeExpense({ id: 'e1' as never, cardId: 'itau' as CardId }),
            makeExpense({ id: 'e2' as never }),
          ],
        },
        savingsEntries: {},
        cardBills: {},
        recurrences: [],
      })

      useLedgerStore.getState().reassignCard('nubank' as CardId, 'inter' as CardId, [])

      const expenses = useLedgerStore.getState().expenses['2026-08' as Month]
      expect(expenses?.[0]?.cardId).toBe('itau')
      expect(expenses?.[1]?.cardId).toBeUndefined()
    })
  })

  describe('entry and rule CRUD', () => {
    const m = (value: string) => value as Month
    const d = (value: string) => value as IsoDate
    const store = () => useLedgerStore.getState()
    const expenseDraft = (): EntryDraft<Expense> => {
      const { id: _id, month: _m, createdAt: _c, updatedAt: _u, ...rest } = makeExpense()
      return rest
    }
    const incomeDraft = (): EntryDraft<Income> => {
      const { id: _id, month: _m, createdAt: _c, updatedAt: _u, ...rest } = makeIncome()
      return rest
    }
    const ruleDraft = (overrides: Partial<RuleDraft> = {}): RuleDraft => ({
      kind: 'expense',
      startMonth: m('2026-01'),
      endMonth: null,
      template: makeRecurrence().template,
      ...overrides,
    })

    it('creates an income and an expense in the month of their date, each in its own collection', () => {
      const income = store().createEntry('income', { ...incomeDraft(), date: d('2026-09-10') })
      const expense = store().createEntry('expense', expenseDraft())

      expect(store().incomes[m('2026-09')]).toEqual([income])
      expect(store().expenses[expense.month]).toEqual([expense])
      expect(income.createdAt).toBe(income.updatedAt)
      expect(income).not.toHaveProperty('recurrenceId')
    })

    it('updates an entry, moving updatedAt and never createdAt', async () => {
      const entry = store().createEntry('expense', expenseDraft())
      await new Promise((resolve) => setTimeout(resolve, 5))
      store().updateEntry('expense', entry.month, entry.id, { name: 'Dinner' })

      const [updated] = store().expenses[entry.month] ?? []
      expect(updated?.name).toBe('Dinner')
      expect(updated?.createdAt).toBe(entry.createdAt)
      expect(updated?.updatedAt).not.toBe(entry.updatedAt)
    })

    it('deletes an entry, and refuses an unknown one without touching state', () => {
      const entry = store().createEntry('income', incomeDraft())
      store().deleteEntry('income', entry.month, entry.id)
      expect(store().incomes).toEqual({})

      const before = store().expenses
      expect(() => store().deleteEntry('expense', entry.month, entry.id)).toThrow(
        EntryNotFoundError,
      )
      expect(store().expenses).toBe(before)
    })

    it('refuses an income that names a card, in the type and at runtime (invariant 16)', () => {
      const card = 'card-1' as CardId
      const asIncome = { ...expenseDraft(), categoryId: SYSTEM_CATEGORY_IDS.income }
      // @ts-expect-error — an expense draft is not an income draft: it can name a card.
      expect(() => store().createEntry('income', asIncome)).not.toThrow()
      expect(() =>
        // @ts-expect-error — income is not paid by card.
        store().createEntry('income', { ...incomeDraft(), cardId: card }),
      ).toThrow(IncomeCardError)

      const income = store().createEntry('income', incomeDraft())
      const before = store().incomes
      expect(() =>
        // @ts-expect-error — the same on edit.
        store().updateEntry('income', income.month, income.id, { cardId: card }),
      ).toThrow(IncomeCardError)
      expect(store().incomes).toBe(before)

      // A kind not narrowed to a literal gets the strictest draft, not the
      // union of both — so a card cannot slip through as "maybe income".
      const kind = 'income' as EntryKind
      expect(() =>
        // @ts-expect-error — the kind might be income, so no card.
        store().createEntry(kind, { ...expenseDraft(), cardId: card }),
      ).toThrow(IncomeCardError)
    })

    it('refuses an income rule that names a card, in its template or an override', () => {
      const card = 'card-1' as CardId
      const template = { ...makeRecurrence({ kind: 'income' }).template, cardId: card }
      expect(() => store().createRule(ruleDraft({ kind: 'income', template }))).toThrow(
        IncomeCardError,
      )
      const rule = store().createRule(
        ruleDraft({ kind: 'income', template: { ...template, cardId: undefined } }),
      )
      expect(() =>
        store().setRuleException(rule.id, m('2026-03'), { override: { cardId: card } }),
      ).toThrow(IncomeCardError)
      expect(store().recurrences).toEqual([rule])
    })

    describe('naming what no longer exists', () => {
      const gone = 'gone' as CategoryId & CardId & Uuid

      it('refuses a new entry on a missing category, card or goal, and stores nothing', () => {
        const before = store()
        expect(() => store().createEntry('income', { ...incomeDraft(), categoryId: gone })).toThrow(
          CategoryNotFoundError,
        )
        expect(() => store().createEntry('expense', { ...expenseDraft(), cardId: gone })).toThrow(
          CardNotFoundError,
        )
        expect(() =>
          store().createSavingsEntry({
            date: d('2026-08-05'),
            name: 'Reserve',
            amount: 1 as Cents,
            categoryId: SYSTEM_CATEGORY_IDS.savings,
            confirmed: true,
            goalId: gone,
          }),
        ).toThrow(GoalNotFoundError)
        expect(store()).toBe(before)
      })

      it('refuses a category of another type, which an import would refuse too', () => {
        const { expense } = SYSTEM_CATEGORY_IDS
        expect(() =>
          store().createEntry('income', { ...incomeDraft(), categoryId: expense }),
        ).toThrow(CategoryNotFoundError)
      })

      it("refuses one in a rule's template or in one month's override", () => {
        const rule = store().createRule(ruleDraft())
        const template = { ...rule.template, cardId: gone }
        expect(() => store().createRule(ruleDraft({ template }))).toThrow(CardNotFoundError)
        expect(() => store().editRuleFrom(rule.id, m('2026-03'), template)).toThrow(
          CardNotFoundError,
        )
        expect(() =>
          store().setRuleException(rule.id, m('2026-03'), { override: { categoryId: gone } }),
        ).toThrow(CategoryNotFoundError)
        expect(store().recurrences).toEqual([rule])
      })

      it('still changes and deletes a record that already names something missing', () => {
        const entry = makeExpense({ cardId: gone })
        useLedgerStore.setState({ expenses: { [entry.month]: [entry] } })
        store().updateEntry('expense', entry.month, entry.id, { name: 'Dinner' })
        expect(store().expenses[entry.month]?.[0]?.name).toBe('Dinner')
        store().deleteEntry('expense', entry.month, entry.id)
        expect(store().expenses).toEqual({})
      })
    })

    it('creates a rule, and refuses one that ends before it starts', () => {
      const rule = store().createRule(ruleDraft())
      expect(store().recurrences).toEqual([rule])
      expect(() => store().createRule(ruleDraft({ endMonth: m('2025-12') }))).toThrow(
        MonthOutsideRecurrenceError,
      )
      expect(store().recurrences).toEqual([rule])
    })

    it('skips a month and undoes it back to the override that was there', () => {
      const rule = store().createRule(ruleDraft())
      const override = { override: { amount: 1 as Cents } }
      expect(store().setRuleException(rule.id, m('2026-03'), override)).toBeUndefined()

      const previous = store().setRuleException(rule.id, m('2026-03'), { skip: true })
      expect(previous).toEqual(override)
      store().setRuleException(rule.id, m('2026-03'), previous ?? null)
      expect(store().recurrences[0]?.exceptions).toEqual({ [m('2026-03')]: override })

      store().setRuleException(rule.id, m('2026-03'), null)
      expect(store().recurrences[0]?.exceptions).toEqual({})
    })

    it('refuses an exception outside the rule, and an unknown rule', () => {
      const rule = store().createRule(ruleDraft({ endMonth: m('2026-06') }))
      expect(() => store().setRuleException(rule.id, m('2026-07'), { skip: true })).toThrow(
        MonthOutsideRecurrenceError,
      )
      expect(() => store().setRuleException('ghost' as Uuid, m('2026-03'), null)).toThrow(
        RecurrenceNotFoundError,
      )
    })

    it('edits from a later month by splitting, and from the first month in place', () => {
      const rule = store().createRule(ruleDraft())
      const template = { ...rule.template, amount: 7 as Cents }

      expect(store().editRuleFrom(rule.id, m('2026-01'), template)).toEqual([{ ...rule, template }])
      expect(store().recurrences).toEqual([{ ...rule, template }])

      const later = { ...template, amount: 9 as Cents }
      const replacement = store().editRuleFrom(rule.id, m('2026-05'), later)
      expect(replacement).toEqual(store().recurrences)
      const [before, after] = store().recurrences
      expect(before).toMatchObject({ id: rule.id, endMonth: '2026-04', template })
      expect(after).toMatchObject({ startMonth: '2026-05', endMonth: null, template: later })
    })

    it('deletes from a later month by closing, and from the first month entirely', () => {
      const rule = store().createRule(ruleDraft())
      store().deleteRuleFrom(rule.id, m('2026-04'))
      expect(store().recurrences[0]?.endMonth).toBe('2026-03')

      store().deleteRuleFrom(rule.id, m('2026-01'))
      expect(store().recurrences).toEqual([])
    })

    it("moves a rule's end", () => {
      const rule = store().createRule(ruleDraft())
      store().setRuleEnd(rule.id, m('2026-12'))
      expect(store().recurrences[0]?.endMonth).toBe('2026-12')
      store().setRuleEnd(rule.id, null)
      expect(store().recurrences[0]?.endMonth).toBeNull()
    })

    it('converts a single entry into a rule, leaving its month one row', () => {
      const entry = store().createEntry('expense', { ...expenseDraft(), date: d('2026-08-20') })
      const rule = store().convertToRule('expense', entry.month, entry.id, null)

      expect(store().expenses).toEqual({})
      expect(store().recurrences).toEqual([rule])
      expect(rule).toMatchObject({ kind: 'expense', startMonth: '2026-08', endMonth: null })
      expect(rule.template.day).toBe(20)
    })

    it('converts a rule into a single entry at a month, closing the rule before it', () => {
      const rule = store().createRule(
        ruleDraft({ kind: 'income', template: makeRecurrence({ kind: 'income' }).template }),
      )
      const entry = store().convertToEntry(rule.id, m('2026-05'))

      expect(store().incomes[m('2026-05')]).toEqual([entry])
      expect(store().recurrences[0]?.endMonth).toBe('2026-04')

      store().convertToEntry(rule.id, m('2026-01'))
      expect(store().recurrences).toEqual([])
      expect(Object.keys(store().incomes).toSorted()).toEqual(['2026-01', '2026-05'])
    })

    it("refuses a rule change that would break an imported entry's link, writing nothing", () => {
      const rule = store().createRule(ruleDraft({ endMonth: m('2026-03') }))
      const linked = makeExpense({ month: m('2026-05'), recurrenceId: rule.id })
      useLedgerStore.setState({ expenses: { [m('2026-05')]: [linked] } })
      const before = store().recurrences

      expect(() => store().setRuleEnd(rule.id, null)).toThrow(RecurrenceLinkError)
      expect(() => store().deleteRuleFrom(rule.id, m('2026-01'))).toThrow(RecurrenceLinkError)
      expect(store().recurrences).toBe(before)
    })

    it('leaves state valid under invariant 15 after every conversion', () => {
      const entry = store().createEntry('expense', expenseDraft())
      const rule = store().convertToRule('expense', entry.month, entry.id, null)
      store().convertToEntry(rule.id, m('2026-12'))

      const { incomes, expenses, savingsEntries, recurrences, cardBills, horizon } = store()
      const result = validate({
        categories: systemCategories(),
        creditCards: [],
        incomes,
        expenses,
        savingsEntries,
        cardBills,
        recurrences,
        installments: [],
        goals: [],
        horizon,
      })
      expect(result).toEqual({ ok: true })
    })
    describe('savings entries', () => {
      const savingsDraft = (): EntryDraft<SavingsEntry> => {
        const { id: _id, month: _m, createdAt: _c, updatedAt: _u, ...rest } = makeSavingsEntry()
        return rest
      }

      it('creates a savings entry in the month of its date, confirmed and with no goal', () => {
        const entry = store().createSavingsEntry({ ...savingsDraft(), date: d('2026-10-03') })

        expect(store().savingsEntries[m('2026-10')]).toEqual([entry])
        expect(entry.confirmed).toBe(true)
        expect(entry).not.toHaveProperty('goalId')
        expect(entry.createdAt).toBe(entry.updatedAt)
      })

      it('updates a savings entry, moving it when its date leaves the month', () => {
        const entry = store().createSavingsEntry(savingsDraft())
        store().updateSavingsEntry(entry.month, entry.id, {
          name: 'Emergency fund',
          date: d('2026-11-20'),
        })

        expect(store().savingsEntries[entry.month]).toBeUndefined()
        const [moved] = store().savingsEntries[m('2026-11')] ?? []
        expect(moved).toMatchObject({ id: entry.id, name: 'Emergency fund', month: '2026-11' })
      })

      it('deletes a savings entry, and refuses an unknown one without touching state', () => {
        const entry = store().createSavingsEntry(savingsDraft())
        store().deleteSavingsEntry(entry.month, entry.id)
        expect(store().savingsEntries).toEqual({})

        expect(() => store().deleteSavingsEntry(entry.month, entry.id)).toThrow(EntryNotFoundError)
        expect(() => store().updateSavingsEntry(entry.month, entry.id, { name: 'x' })).toThrow(
          EntryNotFoundError,
        )
      })
    })
  })
})
