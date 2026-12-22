import { describe, expect, it } from 'vitest'
import type { IsoDate } from './date'
import type {
  CardId,
  Category,
  CategoryId,
  Expense,
  Installment,
  Recurrence,
  TagId,
} from './entities'
import { installmentOccurrence } from './installments'
import type { Uuid } from './ids'
import { rowFields, type MonthRow } from './ledger'
import type { Cents } from './money'
import type { Month } from './month'
import {
  changedFields,
  differingMonths,
  expenseGroupKind,
  groupByCategory,
  groupExpenses,
  rowCardId,
  savingsLocation,
  savingsYieldRate,
  savingsRows,
  selectableMonths,
  spendingBreakdown,
} from './monthly-view'
import { expandMonth } from './recurrence'
import { monthExpenseTotal } from './totals'
import { makeExpense, makeInstallment, makeRecurrence, makeSavingsEntry } from './testing/fixtures'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const HOUSING = 'housing' as CategoryId
const FOOD = 'food' as CategoryId
const LEISURE = 'leisure' as CategoryId

function category(id: CategoryId, order: number): Category {
  return { id, type: 'expense', color: 'x', icon: null, isSystem: false, order }
}

function entryRow(entry: Expense): MonthRow<Expense> {
  return { source: 'entry', date: entry.date, entry }
}

function installmentRow(plan: Installment, month: Month): MonthRow<Expense> {
  const occurrence = installmentOccurrence(plan, month)
  if (occurrence === null) throw new Error('no occurrence')
  return { source: 'installment', date: occurrence.date, occurrence }
}

const LAPTOP = makeInstallment({ startMonth: '2026-08' as Month })

function ruleRow(rule: Recurrence, month: Month): MonthRow<Expense> {
  const [occurrence] = expandMonth([rule], month, m('2027-12'))
  if (occurrence === undefined) throw new Error('no occurrence')
  return { source: 'rule', date: occurrence.date, occurrence }
}

const RENT = makeRecurrence({
  id: 'rent' as Uuid,
  startMonth: m('2026-07'),
  template: { name: 'Rent', day: 5, amount: cents(240000), categoryId: HOUSING },
})

describe('rowFields', () => {
  it("reads a stored entry's own fields", () => {
    const entry = makeExpense({ name: 'Lunch', amount: cents(3500), categoryId: FOOD })
    expect(rowFields(entryRow(entry))).toEqual({
      name: 'Lunch',
      amount: cents(3500),
      categoryId: FOOD,
    })
  })

  it("reads an occurrence's template in effect, override applied", () => {
    const rule = {
      ...RENT,
      exceptions: { [m('2026-10')]: { override: { amount: cents(255000) } } },
    }
    expect(rowFields(ruleRow(rule, m('2026-10')))).toEqual({
      name: 'Rent',
      amount: cents(255000),
      categoryId: HOUSING,
    })
  })

  it("reads an installment plan's name, instalment and category", () => {
    expect(rowFields(installmentRow(LAPTOP, m('2026-09')))).toEqual({
      name: 'Laptop',
      amount: cents(20000),
      categoryId: LAPTOP.categoryId,
    })
  })
})

describe('groupByCategory', () => {
  const categories = [category(HOUSING, 0), category(FOOD, 1), category(LEISURE, 2)]

  it('groups by category in catalogue order, summing each group', () => {
    const lunch = makeExpense({
      id: 'lunch' as Uuid,
      date: '2026-12-02' as IsoDate,
      amount: cents(3500),
      categoryId: FOOD,
    })
    const dinner = makeExpense({
      id: 'dinner' as Uuid,
      date: '2026-12-09' as IsoDate,
      amount: cents(8000),
      categoryId: FOOD,
    })
    const rows = [entryRow(lunch), ruleRow(RENT, m('2026-12')), entryRow(dinner)]

    const groups = groupByCategory(rows, categories)

    expect(groups.map((g) => g.categoryId)).toEqual([HOUSING, FOOD])
    expect(groups.map((g) => g.total)).toEqual([cents(240000), cents(11500)])
    expect(groups[1]?.rows).toEqual([entryRow(lunch), entryRow(dinner)])
  })

  it('follows the catalogue order, not the order rows arrive in', () => {
    const fun = makeExpense({ id: 'fun' as Uuid, categoryId: LEISURE })
    const food = makeExpense({ id: 'food' as Uuid, categoryId: FOOD })

    const groups = groupByCategory(
      [entryRow(fun), entryRow(food)],
      [category(LEISURE, 1), category(FOOD, 0)],
    )

    expect(groups.map((g) => g.categoryId)).toEqual([FOOD, LEISURE])
  })

  it('puts a category the catalogue lacks last, by id', () => {
    const zed = makeExpense({ id: 'z' as Uuid, categoryId: 'zed' as CategoryId })
    const abc = makeExpense({ id: 'a' as Uuid, categoryId: 'abc' as CategoryId })
    const food = makeExpense({ id: 'f' as Uuid, categoryId: FOOD })

    const groups = groupByCategory([entryRow(zed), entryRow(abc), entryRow(food)], categories)

    expect(groups.map((g) => g.categoryId)).toEqual([FOOD, 'abc', 'zed'])
  })

  it('has no group for an empty month', () => {
    expect(groupByCategory([], categories)).toEqual([])
  })
})

describe('differingMonths', () => {
  it('lists nothing for a rule with no exception', () => {
    expect(differingMonths(RENT)).toEqual([])
  })

  it('lists skips and overrides, oldest month first', () => {
    const rule: Recurrence = {
      ...RENT,
      exceptions: {
        [m('2026-12')]: { skip: true },
        [m('2026-10')]: { override: { amount: cents(255000) } },
      },
    }

    expect(differingMonths(rule)).toEqual([
      {
        month: m('2026-10'),
        kind: 'override',
        template: { ...RENT.template, amount: cents(255000) },
        changed: ['amount'],
      },
      { month: m('2026-12'), kind: 'skip' },
    ])
  })

  it('names what an override changes, amount first', () => {
    const rule: Recurrence = {
      ...RENT,
      exceptions: {
        [m('2026-09')]: { override: { day: 12, name: 'Rent + fee' } },
        [m('2026-10')]: { override: { amount: cents(255000), categoryId: LEISURE } },
      },
    }

    const [september, october] = differingMonths(rule)
    expect(september).toMatchObject({ kind: 'override', changed: ['name', 'day'] })
    expect(september?.kind === 'override' && september.template.name).toBe('Rent + fee')
    expect(october).toMatchObject({ changed: ['amount', 'categoryId'] })
  })
})

describe('changedFields', () => {
  it('counts a cleared optional field and a different tag list, never a restated value', () => {
    const base = { ...RENT.template, cardId: 'nubank' as CardId, tagIds: ['a' as TagId] }

    expect(changedFields(base, { ...base, amount: base.amount })).toEqual([])
    expect(changedFields(base, { ...base, tagIds: ['a' as TagId] })).toEqual([])
    const { tagIds: _none, ...untagged } = base
    expect(changedFields(untagged, { ...untagged, tagIds: [] })).toEqual([])
    const two = { ...base, tagIds: ['a' as TagId, 'b' as TagId] }
    expect(changedFields(two, { ...two, tagIds: ['b' as TagId, 'a' as TagId] })).toEqual([])
    const { cardId: _cleared, ...withoutCard } = base
    expect(changedFields(base, { ...withoutCard, tagIds: ['b' as TagId] })).toEqual([
      'cardId',
      'tagIds',
    ])
  })
})

describe('groupExpenses — Fixas, Variáveis, Cartão / Parcelas', () => {
  const NUBANK = 'nubank' as CardId
  const lunch = makeExpense({ id: 'lunch' as Uuid, amount: cents(3500), categoryId: FOOD })
  const fridge = makeExpense({ id: 'fridge' as Uuid, amount: cents(64000), cardId: NUBANK })
  const phone = makeRecurrence({
    id: 'phone' as Uuid,
    startMonth: m('2026-07'),
    template: { name: 'Phone', day: 9, amount: cents(9900), categoryId: HOUSING, cardId: NUBANK },
  })

  it('puts a rule’s month in Fixas, a single entry in Variáveis, a card in Cartão', () => {
    const groups = groupExpenses([
      entryRow(lunch),
      ruleRow(RENT, m('2026-10')),
      entryRow(fridge),
      ruleRow(phone, m('2026-10')),
    ])
    expect(groups.map((g) => [g.kind, g.rows.length, g.total])).toEqual([
      ['fixed', 1, 240000],
      ['variable', 1, 3500],
      ['card', 2, 64000 + 9900],
    ])
  })

  it('follows a one-month override that takes the card away', () => {
    const cashInOctober: Recurrence = {
      ...phone,
      exceptions: { [m('2026-10')]: { override: { cardId: null } } },
    }
    expect(expenseGroupKind(ruleRow(cashInOctober, m('2026-10')))).toBe('fixed')
    expect(expenseGroupKind(ruleRow(cashInOctober, m('2026-11')))).toBe('card')
  })

  it('puts an installment plan’s month in Cartão, at its instalment’s amount', () => {
    const groups = groupExpenses([entryRow(lunch), installmentRow(LAPTOP, m('2026-10'))])
    expect(groups.map((g) => [g.kind, g.rows.length, g.total])).toEqual([
      ['variable', 1, 3500],
      ['card', 1, 20000],
    ])
    expect(rowCardId(installmentRow(LAPTOP, m('2026-10')))).toBe('card-1')
  })

  it('leaves out a group with no row', () => {
    expect(groupExpenses([entryRow(lunch)]).map((g) => g.kind)).toEqual(['variable'])
    expect(groupExpenses([])).toEqual([])
  })
})

describe('selectableMonths', () => {
  it('offers the month’s year up to the horizon', () => {
    expect(selectableMonths(m('2026-07'), m('2027-03'))).toHaveLength(12)
    expect(selectableMonths(m('2027-02'), m('2027-03'))).toEqual([
      m('2027-01'),
      m('2027-02'),
      m('2027-03'),
    ])
  })
})

describe('savingsRows', () => {
  it('makes every savings entry a stored row, in date order, stable on the same date', () => {
    const late = makeSavingsEntry({ id: 'late' as Uuid, date: '2026-12-20' as IsoDate })
    const first = makeSavingsEntry({ id: 'first' as Uuid, date: '2026-12-05' as IsoDate })
    const second = makeSavingsEntry({ id: 'second' as Uuid, date: '2026-12-05' as IsoDate })

    const rows = savingsRows([late, first, second])

    expect(rows.map((row) => row.source)).toEqual(['entry', 'entry', 'entry'])
    expect(rows.map((row) => (row.source === 'entry' ? row.entry.id : null))).toEqual([
      'first',
      'second',
      'late',
    ])
    expect(rows[0]?.date).toBe('2026-12-05')
  })

  it('has no row for a month with no bucket', () => {
    expect(savingsRows(undefined)).toEqual([])
  })

  it('groups by category like the other columns, with the entry’s own fields', () => {
    const reserve = 'reserve' as CategoryId
    const rows = savingsRows([
      makeSavingsEntry({ id: 'a' as Uuid, amount: cents(150000), categoryId: reserve }),
      makeSavingsEntry({ id: 'b' as Uuid, amount: cents(50000), categoryId: reserve }),
    ])

    const [group] = groupByCategory(rows, [{ ...category(reserve, 0), type: 'savings' }])
    expect(group?.total).toBe(200000)
    expect(rows[0] && rowFields(rows[0])).toEqual({
      name: 'Reserve',
      amount: 150000,
      categoryId: reserve,
    })
  })
})

describe('savingsLocation', () => {
  it('names the place the money was left, trimmed', () => {
    expect(savingsLocation(makeSavingsEntry({ location: '  Conta Nubank ' }))).toBe('Conta Nubank')
  })

  it('is undefined when no place, or only blanks, was given', () => {
    expect(savingsLocation(makeSavingsEntry())).toBeUndefined()
    expect(savingsLocation(makeSavingsEntry({ location: '   ' }))).toBeUndefined()
  })
})

describe('savingsYieldRate', () => {
  it('is the noted return, trimmed, or undefined when blank', () => {
    expect(savingsYieldRate(makeSavingsEntry({ yieldRate: ' 100% CDI ' }))).toBe('100% CDI')
    expect(savingsYieldRate(makeSavingsEntry({ yieldRate: '  ' }))).toBeUndefined()
    expect(savingsYieldRate(makeSavingsEntry())).toBeUndefined()
  })
})

describe('spendingBreakdown', () => {
  const CATALOGUE = [category(HOUSING, 0), category(FOOD, 1), category(LEISURE, 2)]
  const spent = (id: string, amount: number, categoryId: CategoryId, extra = {}) =>
    entryRow(makeExpense({ id: id as Uuid, amount: cents(amount), categoryId, ...extra }))

  it('sums each category, largest first, with bars measured against the largest', () => {
    const lines = spendingBreakdown(
      [spent('a', 1000, FOOD), spent('b', 8000, HOUSING), spent('c', 3000, FOOD)],
      CATALOGUE,
    )
    expect(lines).toEqual([
      { kind: 'category', categoryId: HOUSING, total: 8000, share: 1 },
      { kind: 'category', categoryId: FOOD, total: 4000, share: 0.5 },
    ])
  })

  it('puts every installment in one line of its own, not under the plans’ categories', () => {
    const plan = (id: string, categoryId: CategoryId) =>
      makeInstallment({
        id: id as Uuid,
        categoryId,
        startMonth: m('2026-08'),
        amountPerInstallment: cents(2500),
      })
    const lines = spendingBreakdown(
      [
        spent('a', 1000, FOOD),
        installmentRow(plan('p1', FOOD), m('2026-08')),
        installmentRow(plan('p2', 'other-expense' as CategoryId), m('2026-08')),
      ],
      CATALOGUE,
    )
    expect(lines).toEqual([
      { kind: 'installment', total: 5000, share: 1 },
      { kind: 'category', categoryId: FOOD, total: 1000, share: 0.2 },
    ])
  })

  it('keeps a card purchase and a rule’s month under their category', () => {
    const lines = spendingBreakdown(
      [spent('a', 1000, FOOD, { cardId: 'nubank' as CardId }), ruleRow(RENT, m('2026-08'))],
      CATALOGUE,
    )
    expect(lines.map((line) => line.kind)).toEqual(['category', 'category'])
  })

  it('adds up to the month’s one expense total', () => {
    const rows = [
      spent('a', 1234, FOOD),
      spent('b', 999, 'gone' as CategoryId),
      ruleRow(RENT, m('2026-08')),
      installmentRow(LAPTOP, m('2026-08')),
    ]
    const added = spendingBreakdown(rows, CATALOGUE).reduce((all, line) => all + line.total, 0)
    expect(added).toBe(monthExpenseTotal(rows))
  })

  it('breaks a tie by the catalogue’s order, installments last', () => {
    const plan = makeInstallment({
      startMonth: m('2026-08'),
      amountPerInstallment: cents(1000),
    })
    const lines = spendingBreakdown(
      [installmentRow(plan, m('2026-08')), spent('a', 1000, LEISURE), spent('b', 1000, HOUSING)],
      CATALOGUE,
    )
    expect(lines.map((line) => (line.kind === 'category' ? line.categoryId : line.kind))).toEqual([
      HOUSING,
      LEISURE,
      'installment',
    ])
  })

  it('has no line for a month without expenses, and no broken bar for one at zero', () => {
    expect(spendingBreakdown([], CATALOGUE)).toEqual([])
    expect(spendingBreakdown([spent('a', 0, FOOD)], CATALOGUE)).toEqual([
      { kind: 'category', categoryId: FOOD, total: 0, share: 0 },
    ])
  })
})
