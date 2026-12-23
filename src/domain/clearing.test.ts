import { describe, expect, it } from 'vitest'
import {
  deletableYears,
  deleteYear,
  hasEntries,
  noEntries,
  plansCrossing,
  type EntryRecords,
} from './clearing'
import type { CardId, Recurrence } from './entities'
import type { Uuid } from './ids'
import { validate } from './invariants'
import { monthRows } from './ledger'
import { range, yearOf, type Month } from './month'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
  systemCategories,
} from './testing/fixtures'

const m = (value: string) => value as Month
const uuid = (value: string) => value as Uuid
const HORIZON = m('2028-12')

/** `newId` with ids a test can name. */
function ids() {
  let next = 0
  return () => uuid(`new-${++next}`)
}

const at = (month: string) => ({ month: m(month), date: `${month}-10` as never })

const bill = (month: string) => ({
  cardId: 'card-1' as never,
  month: m(month),
  total: 90000 as never,
})

/** Every kind of row, over and around 2026. */
function records(): EntryRecords {
  return {
    incomes: {
      [m('2025-12')]: [makeIncome({ id: uuid('i-2025'), ...at('2025-12') })],
      [m('2026-01')]: [makeIncome({ id: uuid('i-2026'), ...at('2026-01') })],
    },
    expenses: {
      [m('2026-12')]: [makeExpense({ id: uuid('e-2026'), ...at('2026-12') })],
      [m('2027-01')]: [makeExpense({ id: uuid('e-2027'), ...at('2027-01') })],
    },
    savingsEntries: {
      [m('2026-06')]: [makeSavingsEntry({ id: uuid('s-2026'), ...at('2026-06') })],
    },
    cardBills: {
      [m('2025-12')]: [bill('2025-12')],
      [m('2026-03')]: [bill('2026-03')],
    },
    recurrences: [
      makeRecurrence({
        id: uuid('across'),
        startMonth: m('2025-03'),
        exceptions: {
          [m('2025-05')]: { skip: true },
          [m('2026-05')]: { skip: true },
          [m('2027-05')]: { override: { name: 'Dearer rent' } },
        },
      }),
      makeRecurrence({ id: uuid('ends'), startMonth: m('2025-11'), endMonth: m('2026-02') }),
      makeRecurrence({ id: uuid('starts'), startMonth: m('2026-11'), endMonth: m('2027-02') }),
      makeRecurrence({ id: uuid('inside'), startMonth: m('2026-01'), endMonth: m('2026-12') }),
      makeRecurrence({ id: uuid('before'), startMonth: m('2025-01'), endMonth: m('2025-12') }),
      makeRecurrence({ id: uuid('after'), startMonth: m('2027-01') }),
    ],
    installments: [
      makeInstallment({ id: uuid('p-in'), startMonth: m('2026-01'), totalInstallments: 12 }),
      makeInstallment({ id: uuid('p-out'), startMonth: m('2026-02'), totalInstallments: 12 }),
      makeInstallment({ id: uuid('p-over'), startMonth: m('2025-12'), totalInstallments: 14 }),
      makeInstallment({ id: uuid('p-past'), startMonth: m('2025-01'), totalInstallments: 12 }),
    ],
  }
}

/** What `month` shows of the ledger's two rule-bearing kinds, without rule ids: a split renames one. */
function shown(data: EntryRecords, month: Month) {
  const income = monthRows(data.incomes[month], data.recurrences, 'income', month, HORIZON)
  const expense = monthRows(data.expenses[month], data.recurrences, 'expense', month, HORIZON)
  return JSON.stringify([income, expense, data.savingsEntries[month] ?? []], (key, value) =>
    key === 'recurrence' ? undefined : value,
  )
}

describe('deleteYear', () => {
  it('empties the year and leaves every other month as it was', () => {
    const before = records()
    const after = deleteYear(before, 2026, ids())

    for (const month of range(m('2025-01'), HORIZON)) {
      if (yearOf(month) === 2026) expect(shown(after, month)).toBe('[[],[],[]]')
      else expect(shown(after, month)).toBe(shown(before, month))
    }
  })

  it('cuts each rule to what is outside the year', () => {
    const { recurrences } = deleteYear(records(), 2026, ids())
    expect(recurrences.map(({ id, startMonth, endMonth }) => [id, startMonth, endMonth])).toEqual([
      ['across', '2025-03', '2025-12'],
      ['new-1', '2027-01', null],
      ['ends', '2025-11', '2025-12'],
      ['starts', '2027-01', '2027-02'],
      ['before', '2025-01', '2025-12'],
      ['after', '2027-01', null],
    ])
    expect(recurrences[0]!.exceptions).toEqual({ '2025-05': { skip: true } })
    expect(recurrences[1]!.exceptions).toEqual({
      '2027-05': { override: { name: 'Dearer rent' } },
    })
  })

  it('deletes a plan only when all of it is in the year', () => {
    const before = records()
    const { installments } = deleteYear(before, 2026, ids())
    expect(installments.map(({ id }) => id)).toEqual(['p-out', 'p-over', 'p-past'])
    expect(plansCrossing(before.installments, 2026).map(({ id }) => id)).toEqual([
      'p-out',
      'p-over',
    ])
  })

  it('leaves data the backup would accept, links to a deleted rule included', () => {
    const data = records()
    // Older data may hold a stored entry linked to a rule that skips its month.
    data.expenses[m('2025-06')] = [
      makeExpense({ id: uuid('linked'), ...at('2025-06'), recurrenceId: uuid('inside') }),
    ]
    const after = deleteYear(data, 2026, ids())
    expect(after.expenses[m('2025-06')]![0]).not.toHaveProperty('recurrenceId')
    const card = {
      id: 'card-1' as CardId,
      name: 'Card',
      color: 'oklch(0.62 0.10 250)',
      limit: null,
      order: 0,
    }
    const result = validate({
      ...after,
      horizon: HORIZON,
      goals: [],
      categories: systemCategories(),
      creditCards: [card as never],
    })
    expect(result).toEqual({ ok: true })
  })
})

describe('deletableYears', () => {
  it('lists the years something would be deleted from, the latest first', () => {
    expect(deletableYears(records(), HORIZON)).toEqual([2028, 2027, 2026, 2025])
  })

  it('stops at the horizon, and passes over a year a rule only skips', () => {
    const rule = makeRecurrence({ startMonth: m('2025-12'), endMonth: m('2027-01') })
    const exceptions = Object.fromEntries(
      range(m('2026-01'), m('2026-12')).map((month) => [month, { skip: true }]),
    ) as Recurrence['exceptions']
    const data = { ...noEntries(), recurrences: [{ ...rule, exceptions }] }
    expect(deletableYears(data, HORIZON)).toEqual([2027, 2025])
    expect(deletableYears(data, m('2026-12'))).toEqual([2025])
  })

  it('offers no year whose only rows are of a plan that would stay', () => {
    const installments = [makeInstallment({ startMonth: m('2026-12'), totalInstallments: 2 })]
    expect(deletableYears({ ...noEntries(), installments }, HORIZON)).toEqual([])
  })

  it('no longer lists a year once it is deleted', () => {
    const after = deleteYear(records(), 2026, ids())
    expect(deletableYears(after, HORIZON)).toEqual([2028, 2027, 2025])
  })
})

describe('hasEntries', () => {
  it('is false for months left empty, and true for a rule or a plan alone', () => {
    expect(hasEntries(noEntries())).toBe(false)
    expect(hasEntries({ ...noEntries(), incomes: { [m('2026-01')]: [] } })).toBe(false)
    expect(hasEntries({ ...noEntries(), recurrences: [makeRecurrence()] })).toBe(true)
    expect(hasEntries({ ...noEntries(), installments: [makeInstallment()] })).toBe(true)
    expect(hasEntries(records())).toBe(true)
  })
})

describe('card bills', () => {
  it('go with the year they are in, and the other years keep theirs', () => {
    expect(Object.keys(deleteYear(records(), 2026, ids()).cardBills)).toEqual(['2025-12'])
  })

  it('are something to delete on their own', () => {
    const only = { ...noEntries(), cardBills: { [m('2026-03')]: [bill('2026-03')] } }

    expect(hasEntries(only)).toBe(true)
    expect(deletableYears(only, m('2026-12'))).toEqual([2026])
  })
})
