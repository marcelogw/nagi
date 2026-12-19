import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { CardId, Recurrence, RecurrenceException, RecurrenceTemplate } from './entities'
import { MAX_DAY_OF_MONTH, MIN_DAY_OF_MONTH, SYSTEM_CATEGORY_IDS } from './entities'
import type { Cents } from './money'
import { diffMonths, offset, range, type Month } from './month'
import type { Uuid } from './ids'
import {
  closeAt,
  covers,
  expand,
  expandMonth,
  MonthOutsideRecurrenceError,
  occursIn,
  setException,
  splitAt,
  toRecurring,
  toSingle,
  EntryAlreadyRecurringError,
  UndefinedOverrideKeyError,
  NullOverrideKeyError,
  effectiveTemplate,
  type ConvertibleEntry,
} from './recurrence'
import { arbitraryLocalCents, arbitraryLocalMonth } from './testing/arbitraries'
import { makeExpense, makeIncome, makeRecurrence } from './testing/fixtures'
import { dateInMonth, type IsoDate, type Timestamp } from './date'

/** Test-only cast for a literal that is already known to be well-formed. */
const m = (value: string): Month => value as Month

const cents = (value: number): Cents => value as Cents

const uuid = (value: string): Uuid => value as Uuid

// Far enough ahead that a test about ranges is never quietly about the horizon
// instead. Every test that is about the horizon names its own.
const FAR_HORIZON = m('2099-12')

describe('covers', () => {
  const rule = makeRecurrence({ startMonth: m('2026-03'), endMonth: m('2026-06') })

  it('accepts both ends of the range and rejects either side of it', () => {
    expect(covers(rule, m('2026-02'))).toBe(false)
    expect(covers(rule, m('2026-03'))).toBe(true)
    expect(covers(rule, m('2026-06'))).toBe(true)
    expect(covers(rule, m('2026-07'))).toBe(false)
  })

  it('has no upper bound for an open-ended rule', () => {
    const open = makeRecurrence({ startMonth: m('2026-03'), endMonth: null })
    expect(covers(open, m('2199-01'))).toBe(true)
  })
})

describe('expand', () => {
  it('yields the rule’s template for a month inside the range', () => {
    const rule = makeRecurrence({ startMonth: m('2026-01') })

    expect(expand(rule, m('2026-05'), FAR_HORIZON)).toEqual({
      recurrence: rule,
      month: m('2026-05'),
      date: '2026-05-01',
      template: rule.template,
    })
  })

  it('dates the row on the template’s day, clamped to a short month’s last day', () => {
    const rule = makeRecurrence({
      startMonth: m('2024-01'),
      template: { ...makeRecurrence().template, day: 31 },
    })

    expect(expand(rule, m('2024-01'), FAR_HORIZON)?.date).toBe('2024-01-31')
    expect(expand(rule, m('2024-02'), FAR_HORIZON)?.date).toBe('2024-02-29')
    expect(expand(rule, m('2025-02'), FAR_HORIZON)?.date).toBe('2025-02-28')
    expect(expand(rule, m('2024-04'), FAR_HORIZON)?.date).toBe('2024-04-30')
  })

  it('dates an overridden month on the override’s day', () => {
    const rule = setException(
      makeRecurrence({
        startMonth: m('2026-01'),
        template: { ...makeRecurrence().template, day: 5 },
      }),
      m('2026-03'),
      { override: { day: 20 } },
    )

    expect(expand(rule, m('2026-03'), FAR_HORIZON)?.date).toBe('2026-03-20')
    expect(expand(rule, m('2026-04'), FAR_HORIZON)?.date).toBe('2026-04-05')
  })

  it('yields nothing before the rule starts or after it ends', () => {
    const rule = makeRecurrence({ startMonth: m('2026-03'), endMonth: m('2026-05') })

    expect(expand(rule, m('2026-02'), FAR_HORIZON)).toBeNull()
    expect(expand(rule, m('2026-06'), FAR_HORIZON)).toBeNull()
  })

  it('never expands an open-ended rule past the horizon', () => {
    const rule = makeRecurrence({ startMonth: m('2026-01'), endMonth: null })

    expect(expand(rule, m('2026-12'), m('2026-12'))).not.toBeNull()
    expect(expand(rule, m('2027-01'), m('2026-12'))).toBeNull()
  })

  it('stops a closed rule at the horizon too', () => {
    // The horizon bounds derivation, not just open-endedness: a month past it
    // is not navigable, so a row there could never be shown. An installment
    // plan is the one thing summed beyond it, and it is not a recurrence.
    const rule = makeRecurrence({ startMonth: m('2026-01'), endMonth: m('2027-06') })

    expect(expand(rule, m('2027-01'), m('2026-12'))).toBeNull()
  })

  it('expands well beyond 24 months when the horizon allows it', () => {
    const rule = makeRecurrence({ startMonth: m('2026-01'), endMonth: null })
    const twoYearsOn = offset(m('2026-01'), 24)

    expect(expand(rule, twoYearsOn, m('2026-12'))).toBeNull()
    expect(expand(rule, twoYearsOn, m('2028-12'))?.month).toBe(twoYearsOn)
    expect(expand(rule, offset(m('2026-01'), 120), m('2099-12'))?.month).toBe(
      offset(m('2026-01'), 120),
    )
  })

  it('yields nothing for a skipped month, and the rule’s template for the next', () => {
    const rule = makeRecurrence({
      startMonth: m('2026-01'),
      exceptions: { [m('2026-04')]: { skip: true } },
    })

    expect(expand(rule, m('2026-04'), FAR_HORIZON)).toBeNull()
    expect(expand(rule, m('2026-05'), FAR_HORIZON)?.template).toEqual(rule.template)
  })

  it('merges an override over the template without touching the stored rule', () => {
    const rule = makeRecurrence({
      startMonth: m('2026-01'),
      exceptions: { [m('2026-04')]: { override: { amount: cents(150000) } } },
    })

    expect(expand(rule, m('2026-04'), FAR_HORIZON)?.template).toEqual({
      ...rule.template,
      amount: cents(150000),
    })
    expect(rule.template.amount).toBe(cents(100000))
  })

  it('never lets an override key holding undefined erase the template’s field', () => {
    // `setException` and invariant 13 refuse this shape; expansion still holds
    // if one reaches it in memory.
    const rule = makeRecurrence({
      startMonth: m('2026-01'),
      exceptions: { [m('2026-04')]: { override: { amount: undefined, name: 'Rent (April)' } } },
    })

    expect(expand(rule, m('2026-04'), FAR_HORIZON)?.template).toEqual({
      ...rule.template,
      name: 'Rent (April)',
    })
  })
})

describe('occursIn', () => {
  it('is false for a skipped month that the range still covers', () => {
    const rule = makeRecurrence({
      startMonth: m('2026-01'),
      exceptions: { [m('2026-04')]: { skip: true } },
    })

    expect(covers(rule, m('2026-04'))).toBe(true)
    expect(occursIn(rule, m('2026-04'), FAR_HORIZON)).toBe(false)
  })
})

describe('expandMonth', () => {
  it('keeps the rules that produce a row, in the order given', () => {
    const rent = makeRecurrence({ id: 'r1', startMonth: m('2026-01') } as Partial<Recurrence>)
    const salary = makeRecurrence({
      id: 'r2',
      kind: 'income',
      startMonth: m('2026-06'),
    } as Partial<Recurrence>)

    expect(expandMonth([rent, salary], m('2026-03'), FAR_HORIZON).map((o) => o.recurrence)).toEqual(
      [rent],
    )
    expect(expandMonth([rent, salary], m('2026-07'), FAR_HORIZON).map((o) => o.recurrence)).toEqual(
      [rent, salary],
    )
  })
})

describe('an override that clears an optional field', () => {
  const rule = makeRecurrence({
    startMonth: m('2026-03'),
    template: {
      name: 'Rent',
      day: 5,
      amount: 240000 as Cents,
      categoryId: SYSTEM_CATEGORY_IDS.expense,
      cardId: 'nubank' as CardId,
      description: 'Apartment',
    },
  })

  it('takes the card and the note away for that month only', () => {
    const updated = setException(rule, m('2026-04'), {
      override: { cardId: null, description: null },
    })
    const april = effectiveTemplate(updated, m('2026-04'))
    expect('cardId' in april).toBe(false)
    expect('description' in april).toBe(false)
    expect(effectiveTemplate(updated, m('2026-05'))).toEqual(rule.template)
  })

  it('survives a JSON round trip, unlike undefined', () => {
    const updated = setException(rule, m('2026-04'), { override: { cardId: null } })
    const reloaded = JSON.parse(JSON.stringify(updated)) as Recurrence
    expect(effectiveTemplate(reloaded, m('2026-04'))).toEqual(
      effectiveTemplate(updated, m('2026-04')),
    )
  })

  it('refuses null on a field a month cannot do without', () => {
    for (const key of ['name', 'day', 'amount', 'categoryId', 'tagIds']) {
      const override = { [key]: null } as unknown as Partial<RecurrenceTemplate>
      expect(() => setException(rule, m('2026-04'), { override }), key).toThrow(
        NullOverrideKeyError,
      )
    }
  })
})

describe('setException — the boundary between pointwise and long-term', () => {
  const rule = makeRecurrence({ startMonth: m('2026-03'), endMonth: m('2026-06') })

  it('stores an exception inside the range', () => {
    const updated = setException(rule, m('2026-04'), { skip: true })

    expect(updated.exceptions).toEqual({ [m('2026-04')]: { skip: true } })
    expect(rule.exceptions).toEqual({})
  })

  it('rejects a month before startMonth', () => {
    expect(() => setException(rule, m('2026-02'), { skip: true })).toThrow(
      MonthOutsideRecurrenceError,
    )
  })

  it('rejects a month after endMonth', () => {
    // The state this refuses is the one that would be representable two ways:
    // an exception in a month the rule does not cover says the same thing as
    // endMonth, and a rule with two homes for one fact drifts.
    expect(() => setException(rule, m('2026-07'), { skip: true })).toThrow(
      MonthOutsideRecurrenceError,
    )
  })

  it('rejects an override that sets a template key to undefined', () => {
    // Spread over the template, it would erase a required field — and it would
    // not survive a JSON round trip, so the month would change on reload.
    expect(() => setException(rule, m('2026-04'), { override: { amount: undefined } })).toThrow(
      UndefinedOverrideKeyError,
    )
    expect(() => setException(rule, m('2026-04'), { override: { categoryId: undefined } })).toThrow(
      UndefinedOverrideKeyError,
    )
  })

  it('stores no empty override — it clears the month instead', () => {
    // `{}` says what no exception says; storing it gives one state two shapes.
    expect(setException(rule, m('2026-04'), { override: {} }).exceptions).toEqual({})

    const skipped = setException(rule, m('2026-04'), { skip: true })
    const kept = setException(skipped, m('2026-05'), { skip: true })
    expect(setException(kept, m('2026-04'), { override: {} }).exceptions).toEqual({
      [m('2026-05')]: { skip: true },
    })
  })

  it('accepts any month of an open-ended rule at or after its start', () => {
    const open = makeRecurrence({ startMonth: m('2026-03'), endMonth: null })

    expect(setException(open, m('2199-01'), { skip: true }).exceptions).toHaveProperty('2199-01')
    expect(() => setException(open, m('2026-02'), { skip: true })).toThrow(
      MonthOutsideRecurrenceError,
    )
  })
})

describe('closeAt', () => {
  const rule = makeRecurrence({
    startMonth: m('2026-03'),
    endMonth: null,
    exceptions: { [m('2026-04')]: { skip: true }, [m('2026-08')]: { skip: true } },
  })

  it('makes the given month the last one the rule covers', () => {
    const closed = closeAt(rule, m('2026-06'))

    expect(closed.endMonth).toBe('2026-06')
    expect(covers(closed, m('2026-06'))).toBe(true)
    expect(covers(closed, m('2026-07'))).toBe(false)
    expect(rule.endMonth).toBeNull()
  })

  // An exception past the new end would sit outside the range — the state the
  // boundary forbids. Its month no longer exists for this rule.
  it('drops the exceptions past the new end and keeps the rest', () => {
    expect(closeAt(rule, m('2026-06')).exceptions).toEqual({ [m('2026-04')]: { skip: true } })
  })

  it('may close in the start month, leaving a one-month rule', () => {
    expect(closeAt(rule, m('2026-03')).endMonth).toBe('2026-03')
  })

  // Closing never extends: a month the rule does not cover is not one it can
  // end at.
  it('rejects a month outside the range', () => {
    expect(() => closeAt(rule, m('2026-02'))).toThrow(MonthOutsideRecurrenceError)
    const bounded = makeRecurrence({ startMonth: m('2026-03'), endMonth: m('2026-06') })
    expect(() => closeAt(bounded, m('2026-07'))).toThrow(MonthOutsideRecurrenceError)
  })
})

describe('splitAt', () => {
  const rule = makeRecurrence({
    startMonth: m('2026-03'),
    endMonth: m('2026-12'),
    exceptions: { [m('2026-04')]: { skip: true }, [m('2026-09')]: { skip: true } },
  })
  const nextId = uuid('r-next')

  it('closes the rule at M−1 and opens a new one at M with the same end', () => {
    const [before, after] = splitAt(rule, m('2026-07'), nextId)

    expect(before).toMatchObject({ id: rule.id, startMonth: '2026-03', endMonth: '2026-06' })
    expect(after).toMatchObject({ id: nextId, startMonth: '2026-07', endMonth: '2026-12' })
    expect(after.kind).toBe(rule.kind)
    expect(after.template).toEqual(rule.template)
  })

  // History is never rewritten: every month keeps the row it had, now owned by
  // exactly one of the two rules.
  it('hands each exception to the rule that now covers its month', () => {
    const [before, after] = splitAt(rule, m('2026-07'), nextId)

    expect(before.exceptions).toEqual({ [m('2026-04')]: { skip: true } })
    expect(after.exceptions).toEqual({ [m('2026-09')]: { skip: true } })
  })

  it('keeps an open-ended rule open-ended on the new side', () => {
    const open = makeRecurrence({ startMonth: m('2026-03'), endMonth: null })

    expect(splitAt(open, m('2027-01'), nextId)[1].endMonth).toBeNull()
  })

  // Splitting at the start would close the old rule before it began. Changing
  // a rule from its first month on is an edit, not a split.
  it('rejects the start month and any month outside the range', () => {
    expect(() => splitAt(rule, m('2026-03'), nextId)).toThrow(MonthOutsideRecurrenceError)
    expect(() => splitAt(rule, m('2027-01'), nextId)).toThrow(MonthOutsideRecurrenceError)
  })
})

/**
 * The generated rules. Composed from the canonical primitive arbitraries — a
 * month built by string formatting, never from a `Date` — so a failure here is
 * this module's, not the generator re-deriving what `month.ts` forbids.
 *
 * `span` is bounded well past 24 months: expansion has no month-count rule in
 * it at all, and a generator that never crossed two years would hide it if one
 * appeared.
 */
const MAX_SPAN = 60

function arbitraryRule(span: fc.Arbitrary<number | null>): fc.Arbitrary<Recurrence> {
  return fc
    .record({
      startMonth: arbitraryLocalMonth(),
      span,
      amount: arbitraryLocalCents(),
      kind: fc.constantFrom<Recurrence['kind']>('income', 'expense'),
      day: fc.integer({ min: MIN_DAY_OF_MONTH, max: MAX_DAY_OF_MONTH }),
    })
    .map(({ startMonth, span: length, amount, kind, day }) =>
      makeRecurrence({
        kind,
        startMonth,
        endMonth: length === null ? null : offset(startMonth, length),
        template: { name: 'Rule', day, amount, categoryId: SYSTEM_CATEGORY_IDS[kind] },
      }),
    )
}

const arbitraryAnyRule = () =>
  arbitraryRule(fc.option(fc.integer({ min: 0, max: MAX_SPAN }), { nil: null }))

function monthSpan(rule: Recurrence): number {
  return rule.endMonth === null ? MAX_SPAN : range(rule.startMonth, rule.endMonth).length - 1
}

describe('properties', () => {
  it('never expands any rule past the horizon', () => {
    fc.assert(
      fc.property(
        arbitraryAnyRule(),
        arbitraryLocalMonth(),
        fc.integer({ min: 1, max: 120 }),
        (rule, horizon, ahead) => {
          expect(expand(rule, offset(horizon, ahead), horizon)).toBeNull()
        },
      ),
    )
  })

  // History is never rewritten: across the original range, each month gets the
  // same row it had, from exactly one of the two rules.
  it('splitAt leaves every month with the row it had, owned by one rule', () => {
    fc.assert(
      fc.property(
        arbitraryRule(fc.integer({ min: 1, max: MAX_SPAN })),
        fc.integer({ min: 1, max: MAX_SPAN }),
        (rule, at) => {
          const end = rule.endMonth ?? rule.startMonth
          const split = offset(rule.startMonth, Math.min(at, monthSpan(rule)))
          const [before, after] = splitAt(rule, split, uuid('r-next'))

          for (const month of range(rule.startMonth, end)) {
            const rows = [before, after].flatMap((r) => expand(r, month, end) ?? [])
            expect(rows).toHaveLength(1)
            expect(rows[0]?.template).toEqual(expand(rule, month, end)?.template)
          }
        },
      ),
    )
  })

  it('expands exactly the months of its range, horizon permitting', () => {
    fc.assert(
      fc.property(
        arbitraryRule(fc.integer({ min: 0, max: MAX_SPAN })),
        fc.integer({ min: 1, max: 6 }),
        (rule, margin) => {
          const end = rule.endMonth ?? rule.startMonth
          const horizon = offset(end, margin)
          const expanded = range(offset(rule.startMonth, -margin), horizon).filter(
            (month) => expand(rule, month, horizon) !== null,
          )

          expect(expanded).toEqual(range(rule.startMonth, end))
        },
      ),
    )
  })

  it('keeps an exception pointwise — it never reaches the next month', () => {
    fc.assert(
      fc.property(
        arbitraryRule(fc.integer({ min: 1, max: MAX_SPAN })),
        fc.integer({ min: 0, max: MAX_SPAN }),
        arbitraryLocalCents(),
        (rule, step, amount) => {
          const at = offset(rule.startMonth, Math.min(step, monthSpan(rule) - 1))
          const next = offset(at, 1)
          const horizon = offset(rule.endMonth ?? rule.startMonth, 1)
          const withException = setException(rule, at, { override: { amount } })

          expect(expand(withException, at, horizon)?.template.amount).toBe(amount)
          expect(expand(withException, next, horizon)?.template).toEqual(rule.template)
        },
      ),
    )
  })

  it('treats income and expense identically — one implementation, not two', () => {
    fc.assert(
      fc.property(arbitraryAnyRule(), arbitraryLocalMonth(), (rule, month) => {
        const horizon = offset(month, 1)
        const swapped: Recurrence = {
          ...rule,
          kind: rule.kind === 'income' ? 'expense' : 'income',
        }
        const asIs = expand(rule, month, horizon)
        const asSwapped = expand(swapped, month, horizon)

        expect(asSwapped?.month).toBe(asIs?.month)
        expect(asSwapped?.template).toEqual<RecurrenceTemplate | undefined>(asIs?.template)
      }),
    )
  })
})

const STAMP = '2026-12-17T12:00:00.000Z' as Timestamp
const ENTRY_ID = uuid('entry-new')
const RULE_ID = uuid('rule-new')

// The generated months run to year 9900, so the properties below look as far
// as a month can be written.
const LAST_MONTH = m('9999-12')

/** How many rows `month` shows: the rule's occurrence, if any, plus the entry, if it is that month's. */
function rowsIn(recurrence: Recurrence | null, entry: ConvertibleEntry, month: Month): number {
  const occurrence = recurrence === null ? 0 : expand(recurrence, month, LAST_MONTH) ? 1 : 0
  return occurrence + (entry.entry.month === month ? 1 : 0)
}

describe('toRecurring', () => {
  it('starts a rule in the entry’s month, on its day, with its fields', () => {
    const entry = makeExpense({
      month: m('2026-03'),
      date: '2026-03-31' as IsoDate,
      name: 'Gym',
      description: 'Monthly',
      amount: cents(9900),
      cardId: 'card-1' as never,
    })

    const rule = toRecurring({ kind: 'expense', entry }, null, RULE_ID)

    expect(rule).toEqual({
      id: RULE_ID,
      kind: 'expense',
      startMonth: '2026-03',
      endMonth: null,
      exceptions: {},
      template: {
        name: 'Gym',
        description: 'Monthly',
        day: 31,
        amount: 9900,
        categoryId: entry.categoryId,
        cardId: 'card-1',
      },
    })
    expect(expand(rule, m('2026-04'), FAR_HORIZON)?.date).toBe('2026-04-30')
  })

  it('takes the end the form gives it', () => {
    const entry = makeIncome({ month: m('2026-03'), date: '2026-03-05' as IsoDate })
    expect(toRecurring({ kind: 'income', entry }, m('2026-08'), RULE_ID).endMonth).toBe('2026-08')
  })

  it('rejects an end before the entry’s month', () => {
    const entry = makeIncome({ month: m('2026-03'), date: '2026-03-05' as IsoDate })
    expect(() => toRecurring({ kind: 'income', entry }, m('2026-02'), RULE_ID)).toThrow(
      MonthOutsideRecurrenceError,
    )
  })

  it('rejects an entry that already belongs to a rule', () => {
    const entry = makeIncome({ recurrenceId: uuid('r0') })
    expect(() => toRecurring({ kind: 'income', entry }, null, RULE_ID)).toThrow(
      EntryAlreadyRecurringError,
    )
  })
})

describe('toSingle', () => {
  const rule = setException(
    makeRecurrence({
      startMonth: m('2026-01'),
      endMonth: m('2026-12'),
      template: { ...makeRecurrence().template, day: 10, cardId: 'card-1' as never },
    }),
    m('2026-05'),
    { override: { amount: cents(1), day: 31 } },
  )

  it('closes the rule at M−1 and makes M an entry with the template in effect', () => {
    const { recurrence, entry } = toSingle(rule, m('2026-05'), ENTRY_ID, STAMP)

    expect(recurrence?.endMonth).toBe('2026-04')
    expect(recurrence?.exceptions).toEqual({})
    expect(entry).toEqual({
      kind: 'expense',
      entry: {
        id: ENTRY_ID,
        month: '2026-05',
        date: '2026-05-31',
        name: rule.template.name,
        amount: 1,
        categoryId: rule.template.categoryId,
        cardId: 'card-1',
        createdAt: STAMP,
        updatedAt: STAMP,
      },
    })
  })

  it('deletes the rule when M is its first month', () => {
    const { recurrence, entry } = toSingle(rule, m('2026-01'), ENTRY_ID, STAMP)
    expect(recurrence).toBeNull()
    expect(entry.entry.date).toBe('2026-01-10')
  })

  it('gives an income rule an income entry, with no card', () => {
    const income = makeRecurrence({ kind: 'income', startMonth: m('2026-01') })
    const { entry } = toSingle(income, m('2026-03'), ENTRY_ID, STAMP)
    expect(entry.kind).toBe('income')
    expect(entry.entry).not.toHaveProperty('cardId')
  })

  it('rejects a month outside the range or a skipped one', () => {
    const skipped = setException(rule, m('2026-07'), { skip: true })
    expect(() => toSingle(skipped, m('2026-07'), ENTRY_ID, STAMP)).toThrow(
      MonthOutsideRecurrenceError,
    )
    expect(() => toSingle(rule, m('2025-12'), ENTRY_ID, STAMP)).toThrow(MonthOutsideRecurrenceError)
    expect(() => toSingle(rule, m('2027-01'), ENTRY_ID, STAMP)).toThrow(MonthOutsideRecurrenceError)
  })
})

// The exit criteria EPIC-005 names, each against the domain alone.
describe('EPIC-005 exit criteria', () => {
  const created = toRecurring(
    {
      kind: 'expense',
      entry: makeExpense({
        month: m('2026-01'),
        date: '2026-01-15' as IsoDate,
        amount: cents(5000),
      }),
    },
    null,
    RULE_ID,
  )

  it('create: a rule made from an entry expands into every month after it', () => {
    for (const month of range(m('2026-01'), m('2026-12'))) {
      expect(expand(created, month, FAR_HORIZON)?.template.amount).toBe(5000)
    }
  })

  it('edit from the middle: months before keep the old amount, months after take the new', () => {
    const [before, after] = splitAt(created, m('2026-06'), uuid('rule-2'))
    const edited = { ...after, template: { ...after.template, amount: cents(7000) } }

    expect(expandMonth([before, edited], m('2026-05'), FAR_HORIZON)[0]?.template.amount).toBe(5000)
    expect(expandMonth([before, edited], m('2026-06'), FAR_HORIZON)[0]?.template.amount).toBe(7000)
    expect(expandMonth([before, edited], m('2026-06'), FAR_HORIZON)).toHaveLength(1)
  })

  it('delete from the middle: the rule stops, the months before stay', () => {
    const closed = closeAt(created, m('2026-05'))
    expect(expand(closed, m('2026-05'), FAR_HORIZON)).not.toBeNull()
    expect(expand(closed, m('2026-06'), FAR_HORIZON)).toBeNull()
  })

  it('convert both ways: single → recurring → single gives the entry back', () => {
    const original = makeExpense({ month: m('2026-01'), date: '2026-01-15' as IsoDate })
    const { recurrence, entry } = toSingle(
      toRecurring({ kind: 'expense', entry: original }, null, RULE_ID),
      m('2026-01'),
      original.id,
      original.createdAt,
    )
    expect(recurrence).toBeNull()
    expect(entry.entry).toEqual({ ...original, updatedAt: original.createdAt })
  })

  it('expansion beyond 24 months', () => {
    expect(expand(created, offset(m('2026-01'), 36), FAR_HORIZON)?.date).toBe('2029-01-15')
  })
})

describe('conversion properties', () => {
  // Rules carrying skips and overrides — a day, an amount or both — so the
  // properties see `effectiveTemplate` and `closeAt` dropping exceptions.
  const arbitraryException: fc.Arbitrary<RecurrenceException> = fc.oneof(
    fc.constant({ skip: true as const }),
    fc
      .record(
        {
          day: fc.integer({ min: MIN_DAY_OF_MONTH, max: MAX_DAY_OF_MONTH }),
          amount: arbitraryLocalCents(),
        },
        { requiredKeys: [] },
      )
      .filter((override) => Object.keys(override).length > 0)
      .map((override) => ({ override })),
  )

  const arbitraryRuleWithExceptions = arbitraryAnyRule().chain((rule) =>
    fc
      .array(fc.tuple(fc.integer({ min: 0, max: monthSpan(rule) }), arbitraryException), {
        maxLength: 8,
      })
      .map((exceptions) =>
        exceptions.reduce(
          (acc, [n, exception]) => setException(acc, offset(rule.startMonth, n), exception),
          rule,
        ),
      ),
  )

  // Drawn from the months that show a row, so no generation loops on a rule
  // whose every month in reach is skipped.
  const ruleAndMonth = arbitraryRuleWithExceptions
    .map((rule) => ({
      rule,
      rows: range(rule.startMonth, offset(rule.startMonth, monthSpan(rule))).filter(
        (month) => !('skip' in (rule.exceptions[month] ?? {})),
      ),
    }))
    .filter(({ rows }) => rows.length > 0)
    .chain(({ rule, rows }) =>
      fc.record({ rule: fc.constant(rule), month: fc.constantFrom(...rows) }),
    )

  it('toSingle refuses a skipped month', () => {
    fc.assert(
      fc.property(arbitraryRuleWithExceptions, (rule) => {
        for (const [month, exception] of Object.entries(rule.exceptions)) {
          if ('skip' in exception) {
            expect(() => toSingle(rule, month as Month, ENTRY_ID, STAMP)).toThrow(
              MonthOutsideRecurrenceError,
            )
          }
        }
      }),
    )
  })

  it('toSingle carries M’s effective template, override included', () => {
    fc.assert(
      fc.property(ruleAndMonth, ({ rule, month }) => {
        const { entry } = toSingle(rule, month, ENTRY_ID, STAMP)
        const occurrence = expand(rule, month, LAST_MONTH)
        expect(entry.entry.amount).toBe(occurrence?.template.amount)
        expect(entry.entry.date).toBe(occurrence?.date)
      }),
    )
  })

  it('toSingle keeps every month before M exactly as it was', () => {
    fc.assert(
      fc.property(ruleAndMonth, ({ rule, month }) => {
        const { recurrence } = toSingle(rule, month, ENTRY_ID, STAMP)
        for (const earlier of range(rule.startMonth, offset(month, -1))) {
          const was = expand(rule, earlier, LAST_MONTH)
          const now = recurrence === null ? null : expand(recurrence, earlier, LAST_MONTH)
          expect(now?.date).toBe(was?.date)
          expect(now?.template).toEqual(was?.template)
        }
      }),
    )
  })

  it('no month ever has two rows after toSingle, and M has exactly one', () => {
    fc.assert(
      fc.property(ruleAndMonth, ({ rule, month }) => {
        const { recurrence, entry } = toSingle(rule, month, ENTRY_ID, STAMP)
        expect(rowsIn(recurrence, entry, month)).toBe(1)
        for (const any of range(rule.startMonth, offset(rule.startMonth, MAX_SPAN))) {
          expect(rowsIn(recurrence, entry, any)).toBeLessThanOrEqual(1)
        }
      }),
    )
  })

  it('single → recurring → single at its month returns the same entry', () => {
    fc.assert(
      fc.property(
        arbitraryLocalMonth(),
        fc.integer({ min: MIN_DAY_OF_MONTH, max: MAX_DAY_OF_MONTH }),
        arbitraryLocalCents(),
        fc.constantFrom<'income' | 'expense'>('income', 'expense'),
        (month, day, amount, kind) => {
          const fields = {
            month,
            date: dateInMonth(month, day),
            amount,
            categoryId: SYSTEM_CATEGORY_IDS[kind],
          }
          const source: ConvertibleEntry =
            kind === 'income'
              ? { kind, entry: makeIncome(fields) }
              : { kind, entry: makeExpense(fields) }
          const { recurrence, entry } = toSingle(
            toRecurring(source, null, RULE_ID),
            month,
            source.entry.id,
            source.entry.createdAt,
          )
          expect(recurrence).toBeNull()
          expect(entry).toEqual({
            kind,
            entry: { ...source.entry, updatedAt: source.entry.createdAt },
          })
        },
      ),
    )
  })

  it('recurring → single → recurring at M covers the same months with one row each', () => {
    fc.assert(
      fc.property(ruleAndMonth, ({ rule, month }) => {
        const { recurrence, entry } = toSingle(rule, month, ENTRY_ID, STAMP)
        const reopened = toRecurring(entry, rule.endMonth, RULE_ID)
        const rules = recurrence === null ? [reopened] : [recurrence, reopened]
        for (const any of range(rule.startMonth, offset(rule.startMonth, MAX_SPAN))) {
          expect(expandMonth(rules, any, LAST_MONTH).length).toBeLessThanOrEqual(1)
          if (diffMonths(month, any) >= 0 && covers(rule, any)) {
            expect(expandMonth(rules, any, LAST_MONTH)).toHaveLength(1)
          }
        }
      }),
    )
  })
})
