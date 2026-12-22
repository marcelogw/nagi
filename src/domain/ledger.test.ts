import { describe, expect, it } from 'vitest'
import type { IsoDate, Timestamp } from './date'
import type { CardId, Expense, Income, Recurrence } from './entities'
import type { Uuid } from './ids'
import {
  addEntry,
  clearException,
  deleteRuleFrom,
  editRuleFrom,
  EntryNotFoundError,
  firstMonthWithRows,
  IncomeCardError,
  InvalidDayError,
  makeEntry,
  makeRule,
  monthRows,
  RecurrenceLinkError,
  RecurrenceNotFoundError,
  assertIncomeHasNoCard,
  assertLinksHold,
  removeEntry,
  replaceRule,
  requireEntry,
  requireRule,
  setRuleEnd,
  updateEntry,
  type EntriesByMonth,
  type EntryDraft,
} from './ledger'
import type { Cents } from './money'
import type { Month } from './month'
import { MonthOutsideRecurrenceError } from './recurrence'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from './testing/fixtures'

const month = (value: string) => value as Month
const date = (value: string) => value as IsoDate
const uuid = (value: string) => value as Uuid
const cents = (value: number) => value as Cents
const T0 = '2026-08-01T10:00:00.000Z' as Timestamp
const T1 = '2026-08-02T10:00:00.000Z' as Timestamp

const draft = (overrides: Partial<EntryDraft<Expense>> = {}): EntryDraft<Expense> => {
  const { id: _id, month: _m, createdAt: _c, updatedAt: _u, ...rest } = makeExpense()
  return { ...rest, ...overrides }
}

describe('makeEntry', () => {
  it('files the entry under the month of its date, with both timestamps at now', () => {
    const entry = makeEntry(draft({ date: date('2026-09-14') }), uuid('e1'), T0)
    expect(entry).toMatchObject({ id: 'e1', month: '2026-09', createdAt: T0, updatedAt: T0 })
  })
})

describe('addEntry / requireEntry / removeEntry', () => {
  const a = makeExpense({ id: uuid('a') })
  const b = makeExpense({ id: uuid('b') })

  it('appends to the month bucket, creating it when absent', () => {
    const one = addEntry({}, a)
    expect(one[a.month]).toEqual([a])
    expect(addEntry(one, b)[a.month]).toEqual([a, b])
  })

  it('finds an entry by month and id, and throws a typed error otherwise', () => {
    const byMonth = addEntry({}, a)
    expect(requireEntry(byMonth, a.month, a.id)).toBe(a)
    expect(() => requireEntry(byMonth, a.month, uuid('ghost'))).toThrow(EntryNotFoundError)
    expect(() => requireEntry(byMonth, month('2030-01'), a.id)).toThrow(EntryNotFoundError)
  })

  it('removes an entry and drops a bucket left empty', () => {
    const byMonth = addEntry(addEntry({}, a), b)
    expect(removeEntry(byMonth, a.month, a.id)[a.month]).toEqual([b])
    expect(removeEntry(addEntry({}, a), a.month, a.id)).toEqual({})
  })

  it('refuses to remove an entry that is not there', () => {
    expect(() => removeEntry({}, a.month, a.id)).toThrow(EntryNotFoundError)
  })

  it('never mutates its input', () => {
    const byMonth: EntriesByMonth<Expense> = Object.freeze({
      [a.month]: Object.freeze([a]),
    }) as never
    expect(() => addEntry(byMonth, b)).not.toThrow()
    expect(() => removeEntry(byMonth, a.month, a.id)).not.toThrow()
  })
})

describe('updateEntry', () => {
  const a = makeExpense({ id: uuid('a'), cardId: 'nubank' as CardId, description: 'note' })
  const b = makeExpense({ id: uuid('b') })
  const byMonth = addEntry(addEntry({}, a), b)

  it('applies the changes in place and moves updatedAt only', () => {
    const next = updateEntry(byMonth, a.month, a.id, { amount: cents(999) }, T1)
    expect(next[a.month]?.map((e) => e.id)).toEqual(['a', 'b'])
    expect(next[a.month]?.[0]).toMatchObject({ amount: 999, createdAt: a.createdAt, updatedAt: T1 })
  })

  it('clears an optional field set to undefined', () => {
    const next = updateEntry(
      byMonth,
      a.month,
      a.id,
      { cardId: undefined, description: undefined },
      T1,
    )
    const entry = next[a.month]?.[0]
    expect(entry).not.toHaveProperty('cardId')
    expect(entry).not.toHaveProperty('description')
  })

  it('moves the entry to the month of a new date', () => {
    const next = updateEntry(byMonth, a.month, a.id, { date: date('2026-10-03') }, T1)
    expect(next[a.month]?.map((e) => e.id)).toEqual(['b'])
    expect(next[month('2026-10')]).toEqual([
      expect.objectContaining({ id: 'a', month: '2026-10', date: '2026-10-03' }),
    ])
  })

  it('throws a typed error for an unknown entry', () => {
    expect(() => updateEntry(byMonth, a.month, uuid('ghost'), {}, T1)).toThrow(EntryNotFoundError)
  })
})

describe('requireRule / replaceRule', () => {
  const r1 = makeRecurrence({ id: uuid('r1') })
  const r2 = makeRecurrence({ id: uuid('r2') })

  it('finds a rule, and throws a typed error otherwise', () => {
    expect(requireRule([r1], r1.id)).toBe(r1)
    expect(() => requireRule([r1], uuid('ghost'))).toThrow(RecurrenceNotFoundError)
  })

  it('replaces a rule in place by none, one or two', () => {
    const r3 = makeRecurrence({ id: uuid('r3') })
    expect(replaceRule([r1, r2], r1.id, [])).toEqual([r2])
    expect(replaceRule([r1, r2], r1.id, [r3])).toEqual([r3, r2])
    expect(replaceRule([r1, r2], r1.id, [r1, r3])).toEqual([r1, r3, r2])
    expect(() => replaceRule([r1], uuid('ghost'), [])).toThrow(RecurrenceNotFoundError)
  })
})

describe('makeRule', () => {
  const base = makeRecurrence()
  const ruleDraft = {
    kind: base.kind,
    startMonth: month('2026-08'),
    endMonth: null,
    template: base.template,
  }

  it('creates a rule with no exceptions', () => {
    expect(makeRule(ruleDraft, uuid('r9'))).toEqual({ ...ruleDraft, id: 'r9', exceptions: {} })
  })

  it('accepts an end month equal to the start', () => {
    expect(makeRule({ ...ruleDraft, endMonth: month('2026-08') }, uuid('r9')).endMonth).toBe(
      '2026-08',
    )
  })

  it('rejects an end before the start', () => {
    expect(() => makeRule({ ...ruleDraft, endMonth: month('2026-07') }, uuid('r9'))).toThrow(
      MonthOutsideRecurrenceError,
    )
  })

  it.each([0, 32, 1.5])('rejects day %o', (day) => {
    expect(() =>
      makeRule({ ...ruleDraft, template: { ...base.template, day } }, uuid('r9')),
    ).toThrow(InvalidDayError)
  })
})

describe('setRuleEnd', () => {
  const rule = makeRecurrence({
    startMonth: month('2026-01'),
    endMonth: month('2026-06'),
    exceptions: { [month('2026-05')]: { skip: true } },
  })

  it('extends the end, or removes it', () => {
    expect(setRuleEnd(rule, month('2026-12')).endMonth).toBe('2026-12')
    expect(setRuleEnd(rule, null).endMonth).toBeNull()
  })

  it('shortens the end and drops exceptions past it', () => {
    const next = setRuleEnd(rule, month('2026-04'))
    expect(next.endMonth).toBe('2026-04')
    expect(next.exceptions).toEqual({})
  })

  it('rejects an end before the start', () => {
    expect(() => setRuleEnd(rule, month('2025-12'))).toThrow(MonthOutsideRecurrenceError)
  })
})

describe('editRuleFrom', () => {
  const rule = makeRecurrence({
    id: uuid('r1'),
    startMonth: month('2026-01'),
    exceptions: {
      [month('2026-02')]: { skip: true },
      [month('2026-05')]: { override: { amount: cents(1) } },
    },
  })
  const template = { ...rule.template, amount: cents(4242), day: 10 }

  it('at the first month, changes the whole rule in place', () => {
    expect(editRuleFrom(rule, month('2026-01'), template, uuid('r2'))).toEqual([
      { ...rule, template },
    ])
  })

  it('later, splits and gives the new half the template, keeping history', () => {
    const [before, after] = editRuleFrom(rule, month('2026-04'), template, uuid('r2'))
    expect(before).toMatchObject({ id: 'r1', endMonth: '2026-03', template: rule.template })
    expect(before?.exceptions).toEqual({ [month('2026-02')]: { skip: true } })
    expect(after).toMatchObject({ id: 'r2', startMonth: '2026-04', endMonth: null, template })
    expect(after?.exceptions).toEqual({ [month('2026-05')]: { override: { amount: 1 } } })
  })

  it('rejects a month outside the rule, and a bad day', () => {
    expect(() => editRuleFrom(rule, month('2025-12'), template, uuid('r2'))).toThrow(
      MonthOutsideRecurrenceError,
    )
    expect(() =>
      editRuleFrom(rule, month('2026-04'), { ...template, day: 40 }, uuid('r2')),
    ).toThrow(InvalidDayError)
  })
})

describe('deleteRuleFrom', () => {
  const rule = makeRecurrence({ startMonth: month('2026-01') })

  it('at the first month, deletes the rule', () => {
    expect(deleteRuleFrom(rule, month('2026-01'))).toEqual([])
  })

  it('later, closes the rule at the month before', () => {
    expect(deleteRuleFrom(rule, month('2026-04'))).toEqual([{ ...rule, endMonth: '2026-03' }])
  })

  it('rejects a month outside the rule', () => {
    expect(() => deleteRuleFrom(rule, month('2025-06'))).toThrow(MonthOutsideRecurrenceError)
  })
})

describe('clearException', () => {
  it('removes the month’s exception, and leaves a month without one alone', () => {
    const rule = makeRecurrence({ exceptions: { [month('2026-03')]: { skip: true } } })
    expect(clearException(rule, month('2026-03')).exceptions).toEqual({})
    expect(clearException(rule, month('2026-04'))).toBe(rule)
  })
})

describe('monthRows', () => {
  const m = month('2026-08')
  const horizon = month('2026-12')
  const late = makeExpense({ id: uuid('late'), date: date('2026-08-20') })
  const early = makeExpense({ id: uuid('early'), date: date('2026-08-02') })
  const rent: Recurrence = makeRecurrence({
    id: uuid('rent'),
    template: { ...makeRecurrence().template, day: 10 },
  })
  const salary: Recurrence = makeRecurrence({ id: uuid('salary'), kind: 'income' })

  it('joins stored entries with the kind’s occurrences, each once, in date order', () => {
    const rows = monthRows<Expense>([late, early], [rent, salary], 'expense', m, horizon)
    expect(
      rows.map((r) =>
        r.source === 'entry' ? r.entry.id : r.source === 'rule' ? r.occurrence.recurrence.id : '',
      ),
    ).toEqual(['early', 'rent', 'late'])
  })

  it('puts an entry before an occurrence on the same date', () => {
    const same = makeExpense({ id: uuid('same'), date: date('2026-08-10') })
    const rows = monthRows<Expense>([same], [rent], 'expense', m, horizon)
    expect(rows.map((r) => r.source)).toEqual(['entry', 'rule'])
  })

  it('derives nothing past the horizon, and handles a month with no bucket', () => {
    expect(monthRows<Income>(undefined, [salary], 'income', month('2027-01'), horizon)).toEqual([])
    expect(monthRows<Income>(undefined, [salary], 'income', m, horizon)).toHaveLength(1)
  })

  it('never returns a skipped month’s occurrence', () => {
    const skipped = { ...rent, exceptions: { [m]: { skip: true as const } } }
    expect(monthRows<Expense>([], [skipped], 'expense', m, horizon)).toEqual([])
  })

  it('adds the installment plans’ months to an expense list, after entries and occurrences on a date', () => {
    const plan = makeInstallment({ id: uuid('plan'), startMonth: month('2026-06'), day: 10 })
    const same = makeExpense({ id: uuid('same'), date: date('2026-08-10') })
    const rows = monthRows<Expense>([same, early], [rent], 'expense', m, horizon, [plan])
    expect(rows.map((r) => r.source)).toEqual(['entry', 'entry', 'rule', 'installment'])
    const last = rows.at(-1)
    expect(last?.source === 'installment' && last.occurrence.number).toBe(3)
  })

  it('never puts an installment in an income list', () => {
    const plan = makeInstallment({ startMonth: m })
    expect(monthRows<Income>([], [], 'income', m, horizon, [plan])).toEqual([])
  })

  it('accepts an income list as well', () => {
    const income = makeIncome()
    expect(monthRows<Income>([income], [], 'income', m, horizon)).toEqual([
      { source: 'entry', date: income.date, entry: income },
    ])
  })
})

describe('firstMonthWithRows', () => {
  const income = { [month('2026-05')]: [makeIncome({ month: month('2026-05') })] }
  const expense = { [month('2026-04')]: [makeExpense({ month: month('2026-04') })] }
  const savings = { [month('2026-03')]: [makeSavingsEntry({ month: month('2026-03') })] }

  it('is null with nothing recorded, an emptied bucket included', () => {
    expect(firstMonthWithRows([], [], [])).toBeNull()
    expect(firstMonthWithRows([{ [month('2026-01')]: [] }], [], [])).toBeNull()
  })

  it('takes the earliest across every kind of entry, rules and plans', () => {
    expect(firstMonthWithRows([income], [], [])).toBe('2026-05')
    expect(firstMonthWithRows([income, expense, savings], [], [])).toBe('2026-03')

    const rule = makeRecurrence({ startMonth: month('2026-02') })
    expect(firstMonthWithRows([income, expense, savings], [rule], [])).toBe('2026-02')

    const plan = makeInstallment({ startMonth: month('2025-12') })
    expect(firstMonthWithRows([income, expense, savings], [rule], [plan])).toBe('2025-12')
  })

  it('passes over the months a rule skips at its start', () => {
    const rule = makeRecurrence({
      startMonth: month('2026-01'),
      exceptions: { [month('2026-01')]: { skip: true }, [month('2026-02')]: { skip: true } },
    })
    expect(firstMonthWithRows([], [rule], [])).toBe('2026-03')
  })

  it('ignores a rule that skips every month it covers', () => {
    const rule = makeRecurrence({
      startMonth: month('2026-01'),
      endMonth: month('2026-01'),
      exceptions: { [month('2026-01')]: { skip: true } },
    })
    expect(firstMonthWithRows([], [rule], [])).toBeNull()
    expect(firstMonthWithRows([income], [rule], [])).toBe('2026-05')
  })
})

describe('review fixes', () => {
  it('makeEntry drops a recurrenceId smuggled in with a whole entry', () => {
    const linked = { ...draft(), recurrenceId: uuid('r1') } as EntryDraft<Expense>
    expect(makeEntry(linked, uuid('e1'), T0)).not.toHaveProperty('recurrenceId')
  })

  it('updateEntry keeps a required field set to undefined, and never writes a link', () => {
    const a = makeExpense({ id: uuid('a') })
    const byMonth = addEntry({}, a)
    const changes = { name: undefined, date: undefined, recurrenceId: uuid('r1') } as never
    const [next] = updateEntry(byMonth, a.month, a.id, changes, T1)[a.month] ?? []
    expect(next).toMatchObject({ name: a.name, date: a.date })
    expect(next).not.toHaveProperty('recurrenceId')
  })

  it('editRuleFrom drops the edited month’s own exception, so the edit shows there', () => {
    const rule = makeRecurrence({
      startMonth: month('2026-01'),
      exceptions: {
        [month('2026-01')]: { override: { amount: cents(1) } },
        [month('2026-05')]: { override: { amount: cents(150) } },
        [month('2026-06')]: { skip: true },
      },
    })
    const template = { ...rule.template, amount: cents(100) }
    expect(
      editRuleFrom(rule, month('2026-01'), template, uuid('r2'))[0]?.exceptions,
    ).not.toHaveProperty('2026-01')
    const [, after] = editRuleFrom(rule, month('2026-05'), template, uuid('r2'))
    expect(after?.exceptions).toEqual({ [month('2026-06')]: { skip: true } })
  })

  it('deleteRuleFrom rejects the month just past the end', () => {
    const rule = makeRecurrence({ startMonth: month('2026-01'), endMonth: month('2026-03') })
    expect(() => deleteRuleFrom(rule, month('2026-04'))).toThrow(MonthOutsideRecurrenceError)
  })

  describe('assertLinksHold', () => {
    const rule = makeRecurrence({
      id: uuid('r1'),
      startMonth: month('2026-01'),
      endMonth: month('2026-03'),
    })
    const linked = makeExpense({ id: uuid('x'), month: month('2026-05'), recurrenceId: uuid('r1') })
    const groups = [{ kind: 'expense' as const, byMonth: addEntry({}, linked) }]

    it('accepts a link to a rule that leaves the month free', () => {
      expect(() => assertLinksHold(groups, [rule])).not.toThrow()
    })

    it('refuses a dangling link, a wrong kind, and a month the rule fills', () => {
      expect(() => assertLinksHold(groups, [])).toThrow(RecurrenceLinkError)
      expect(() => assertLinksHold(groups, [{ ...rule, kind: 'income' }])).toThrow(
        RecurrenceLinkError,
      )
      expect(() => assertLinksHold(groups, [{ ...rule, endMonth: null }])).toThrow(
        RecurrenceLinkError,
      )
    })
  })
})

describe('assertIncomeHasNoCard', () => {
  const card = 'card-1' as CardId
  const incomeRule = (overrides: Partial<Recurrence> = {}): Recurrence =>
    makeRecurrence({ id: uuid('r1'), kind: 'income', ...overrides })

  it('accepts income and income rules with no card, and an expense rule with one', () => {
    const income = makeIncome()
    const expenseRule = makeRecurrence({
      kind: 'expense',
      template: { ...makeRecurrence().template, cardId: card },
    })
    expect(() =>
      assertIncomeHasNoCard({ [income.month]: [income] }, [incomeRule(), expenseRule]),
    ).not.toThrow()
  })

  it('refuses an income carrying a card', () => {
    const income = { ...makeIncome(), cardId: card } as Income
    expect(() => assertIncomeHasNoCard({ [income.month]: [income] }, [])).toThrow(IncomeCardError)
  })

  it.each([
    ['template', { template: { ...makeRecurrence().template, cardId: card } }],
    ['override', { exceptions: { [month('2026-03')]: { override: { cardId: card } } } }],
  ])('refuses an income rule naming a card in its %s', (_label, overrides) => {
    expect(() => assertIncomeHasNoCard({}, [incomeRule(overrides)])).toThrow(IncomeCardError)
  })
})
