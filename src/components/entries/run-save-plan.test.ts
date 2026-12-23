import { beforeEach, describe, expect, it } from 'vitest'
import { CategoryNotFoundError, DEFAULT_CATEGORIES } from '@/domain/categories'
import { CardNotFoundError } from '@/domain/creditCards'
import type { CardId, CategoryId, CreditCard, Recurrence } from '@/domain/entities'
import type { SavePlan, TemplateEdits } from '@/domain/entry-form'
import type { Uuid } from '@/domain/ids'
import { InstallmentNotFoundError } from '@/domain/installments'
import { RecurrenceLinkError, RecurrenceNotFoundError } from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { effectiveTemplate, MonthOutsideRecurrenceError } from '@/domain/recurrence'
import { makeExpense, makeInstallment, makeRecurrence } from '@/domain/testing/fixtures'
import { checkSnapshot } from '@/persistence/import'
import { currentSnapshot } from '@/stores/backup'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { runSavePlan, type EditScope } from './run-save-plan'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const DECEMBER = m('2026-12')
const HOUSING = 'housing' as CategoryId
const [X, Y] = ['x', 'y'] as [CardId, CardId]

const card = (id: CardId, order: number): CreditCard => ({
  id,
  name: id,
  color: 'brand-ink',
  limit: null,
  order,
})

const RENT: Recurrence = makeRecurrence({
  id: 'rent' as Uuid,
  startMonth: m('2026-07'),
  template: { name: 'Rent', day: 5, amount: cents(240000), categoryId: HOUSING },
})

function editPlan(
  edits: TemplateEdits | null,
  rest: Partial<Extract<SavePlan, { action: 'editRule' }>> = {},
): SavePlan {
  return {
    action: 'editRule',
    ruleId: RENT.id,
    month: DECEMBER,
    edits,
    endMonth: undefined,
    openedEnd: null,
    scope: edits === null ? 'none' : 'ask',
    ...rest,
  }
}

const ledger = () => useLedgerStore.getState()
const catalog = () => useCatalogStore.getState()

/** Another tab, or the same one, can change what an open form is about to write to. */
describe('saving over what changed since the form opened', () => {
  beforeEach(() => {
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [RENT],
      horizon: m('2027-12'),
    })
    useCatalogStore.setState({
      categories: [...DEFAULT_CATEGORIES],
      creditCards: [card(X, 0), card(Y, 1)],
    })
    usePlanningStore.setState({ installments: [], goals: [] })
  })

  it('refuses a card that no longer exists, and stores nothing', () => {
    const draft = makeExpense({ cardId: 'gone' as CardId })
    expect(() => runSavePlan({ action: 'createEntry', kind: 'expense', draft })).toThrow(
      CardNotFoundError,
    )
    expect(ledger().expenses).toEqual({})
  })

  it('refuses an edit of a plan that no longer exists, and leaves the horizon alone', () => {
    const { horizon } = ledger()
    expect(() =>
      runSavePlan({
        action: 'updateInstallment',
        installment: makeInstallment(),
        changes: { totalInstallments: 120 },
      }),
    ).toThrow(InstallmentNotFoundError)
    expect(ledger().horizon).toBe(horizon)
  })

  it('covers the horizon of the plan as it is, not as the form opened it', () => {
    const opened = makeInstallment({ cardId: X, startMonth: DECEMBER, totalInstallments: 6 })
    // Another tab moved its start a year on.
    usePlanningStore.setState({ installments: [{ ...opened, startMonth: m('2027-12') }] })
    runSavePlan({
      action: 'updateInstallment',
      installment: opened,
      changes: { totalInstallments: 12 },
    })
    expect(ledger().horizon).toBe('2028-11')
  })

  it.each<EditScope>(['month', 'onwards'])(
    'refuses a deleted card or category in a rule edit answered "%s"',
    (scope) => {
      catalog().deleteCard(X, Y)
      catalog().deleteCategory('leisure' as CategoryId)
      expect(() => runSavePlan(editPlan({ cardId: X }), scope)).toThrow(CardNotFoundError)
      expect(() => runSavePlan(editPlan({ categoryId: 'leisure' as CategoryId }), scope)).toThrow(
        CategoryNotFoundError,
      )
      expect(ledger().recurrences).toEqual([RENT])
    },
  )

  it("keeps the backup restorable when the rule's card is deleted under an overridden month", () => {
    const onCard: Recurrence = {
      ...RENT,
      template: { ...RENT.template, cardId: X },
      exceptions: { [DECEMBER]: { override: { cardId: Y } } },
    }
    useLedgerStore.setState({ recurrences: [onCard] })
    catalog().deleteCard(X, Y)

    runSavePlan(editPlan({ amount: cents(255000) }), 'onwards')

    expect(ledger().recurrences[1]?.template).toEqual({
      ...RENT.template,
      amount: 255000,
      cardId: Y,
    })
    expect(checkSnapshot(currentSnapshot())).toMatchObject({ ok: true })
  })

  it('refuses a conversion whose changes name a deleted card before it converts', () => {
    expect(() =>
      runSavePlan({
        action: 'convertToEntry',
        kind: 'expense',
        ruleId: RENT.id,
        month: DECEMBER,
        changes: { cardId: 'gone' as CardId },
      }),
    ).toThrow(CardNotFoundError)
    expect(ledger().recurrences).toEqual([RENT])
    expect(ledger().expenses).toEqual({})
  })

  describe('a rule another tab edited', () => {
    const renamed = { ...RENT, template: { ...RENT.template, name: 'Flat', day: 9 } }

    it('keeps its changes when only this month is saved', () => {
      useLedgerStore.setState({
        recurrences: [
          { ...renamed, exceptions: { [DECEMBER]: { override: { description: 'late' } } } },
        ],
      })
      runSavePlan(editPlan({ amount: cents(255000) }), 'month')
      expect(ledger().recurrences).toEqual([
        {
          ...renamed,
          exceptions: { [DECEMBER]: { override: { description: 'late', amount: 255000 } } },
        },
      ])
    })

    it('keeps its changes from the month onwards', () => {
      useLedgerStore.setState({ recurrences: [renamed] })
      runSavePlan(editPlan({ amount: cents(255000) }), 'onwards')
      const [before, after] = ledger().recurrences
      expect(before?.template).toEqual(renamed.template)
      expect(after?.template).toEqual({ ...renamed.template, amount: 255000 })
    })

    it('keeps its changes when the whole rule is saved', () => {
      useLedgerStore.setState({ recurrences: [renamed] })
      runSavePlan(editPlan({ amount: cents(255000) }, { month: RENT.startMonth, scope: 'whole' }))
      expect(ledger().recurrences).toEqual([
        { ...renamed, template: { ...renamed.template, amount: 255000 } },
      ])
    })
  })

  it("does not copy a one-month override into the rule's later months", () => {
    useLedgerStore.setState({
      recurrences: [{ ...RENT, exceptions: { [DECEMBER]: { override: { amount: cents(1) } } } }],
    })
    runSavePlan(editPlan({ name: 'Home' }), 'onwards')
    const after = ledger().recurrences[1]
    expect(after && effectiveTemplate(after, m('2027-01'))).toEqual({
      ...RENT.template,
      name: 'Home',
    })
  })

  it.each([
    ['its end', editPlan(null, { endMonth: m('2027-06') }), undefined],
    ['one month', editPlan({ name: 'Home' }), 'month'],
    ['the months from it on', editPlan({ name: 'Home' }), 'onwards'],
  ] as const)('refuses %s once a split gave the month to another rule', (_what, plan, scope) => {
    ledger().editRuleFrom(RENT.id, m('2026-10'), { ...RENT.template, name: 'Flat' })
    const { recurrences } = ledger()
    expect(() => runSavePlan(plan, scope)).toThrow(MonthOutsideRecurrenceError)
    expect(ledger().recurrences).toBe(recurrences)
  })

  it.each([
    [null, undefined],
    [{ name: 'Home' }, 'month'],
    [{ name: 'Home' }, 'onwards'],
  ] as const)(
    'refuses a new end once a split after the month moved it (%o, %s)',
    (edits, scope) => {
      ledger().editRuleFrom(RENT.id, m('2027-02'), { ...RENT.template, name: 'Flat' })
      const { recurrences } = ledger()
      expect(() => runSavePlan(editPlan(edits, { endMonth: m('2027-06') }), scope)).toThrow(
        MonthOutsideRecurrenceError,
      )
      expect(ledger().recurrences).toBe(recurrences)
    },
  )

  it('stores nothing when an imported entry refuses the new end', () => {
    const closed = { ...RENT, endMonth: m('2027-01') }
    const linked = makeExpense({ month: m('2027-03'), recurrenceId: RENT.id })
    useLedgerStore.setState({ recurrences: [closed], expenses: { [linked.month]: [linked] } })
    const plan = editPlan({ name: 'Home' }, { endMonth: m('2027-06'), openedEnd: closed.endMonth })
    expect(() => runSavePlan(plan, 'month')).toThrow(RecurrenceLinkError)
    expect(ledger().recurrences).toEqual([closed])
  })

  it('does not bring back a month skipped since, nor a rule deleted since', () => {
    ledger().setRuleException(RENT.id, DECEMBER, { skip: true })
    expect(() => runSavePlan(editPlan({ name: 'Home' }), 'month')).toThrow(
      MonthOutsideRecurrenceError,
    )
    expect(ledger().recurrences[0]?.exceptions).toEqual({ [DECEMBER]: { skip: true } })

    ledger().deleteRuleFrom(RENT.id, RENT.startMonth)
    expect(() => runSavePlan(editPlan({ name: 'Home' }), 'month')).toThrow(RecurrenceNotFoundError)
    expect(ledger().recurrences).toEqual([])
  })
})
