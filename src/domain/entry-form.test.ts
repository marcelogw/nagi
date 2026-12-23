import { describe, expect, it } from 'vitest'
import type { IsoDate } from './date'
import { SYSTEM_CATEGORY_IDS, type CardId, type CategoryId, type Recurrence } from './entities'
import { installmentOccurrence } from './installments'
import {
  conversionOf,
  paysInInstallments,
  defaultEntryDate,
  templateEdits,
  withEdits,
  endMonthOptions,
  formValuesOf,
  monthsCovered,
  overrideFor,
  planSave,
  validateEntryForm,
  type EditTarget,
  type EntryFormValues,
  type ValidEntry,
} from './entry-form'
import type { Uuid } from './ids'
import { expandMonth } from './recurrence'
import type { Cents } from './money'
import type { Month } from './month'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
  systemCategories,
} from './testing/fixtures'

const m = (value: string) => value as Month
const d = (value: string) => value as IsoDate
const cents = (value: number) => value as Cents

const categories = systemCategories()
const expenseCategory = SYSTEM_CATEGORY_IDS.expense
const incomeCategory = SYSTEM_CATEGORY_IDS.income

function values(overrides: Partial<EntryFormValues> = {}): EntryFormValues {
  return {
    type: 'expense',
    amount: { status: 'valid', cents: cents(51230) },
    categoryId: expenseCategory,
    date: d('2026-07-16'),
    name: 'Groceries',
    repeat: 'once',
    endMonth: null,
    cardId: null,
    description: '',
    payment: 'upfront',
    installmentCount: 12,
    ...overrides,
  }
}

function valid(overrides: Partial<EntryFormValues> = {}, ruleMonth?: Month): ValidEntry {
  const result = validateEntryForm(values(overrides), { categories, ruleMonth })
  if (!result.ok) throw new Error(`invalid fixture: ${JSON.stringify(result.errors)}`)
  return result.entry
}

/** Month M's row of `rule`, as the monthly view hands it to the form. */
function occurrenceTarget(rule: Recurrence, month: Month): EditTarget {
  const [occurrence] = expandMonth([rule], month, m('2027-12'))
  if (occurrence === undefined) throw new Error('no occurrence')
  return rule.kind === 'income'
    ? { kind: 'income', row: { source: 'rule', date: occurrence.date, occurrence } }
    : { kind: 'expense', row: { source: 'rule', date: occurrence.date, occurrence } }
}

describe('validateEntryForm', () => {
  it('accepts a complete form, trimming the name', () => {
    expect(validateEntryForm(values({ name: '  Groceries  ' }), { categories })).toEqual({
      ok: true,
      entry: {
        type: 'expense',
        amount: 51230,
        categoryId: expenseCategory,
        date: '2026-07-16',
        name: 'Groceries',
        repeat: 'once',
        endMonth: null,
      },
    })
  })

  it('names every missing field at once', () => {
    const result = validateEntryForm(
      values({ amount: { status: 'empty' }, categoryId: null, date: null, name: '   ' }),
      { categories },
    )
    expect(result).toEqual({
      ok: false,
      errors: { amount: 'required', categoryId: 'required', date: 'required', name: 'required' },
    })
  })

  it('tells an unreadable amount from a missing one, and refuses a negative one', () => {
    const unreadable = validateEntryForm(values({ amount: { status: 'invalid' } }), { categories })
    const negative = validateEntryForm(values({ amount: { status: 'valid', cents: cents(-1) } }), {
      categories,
    })
    expect(unreadable).toEqual({ ok: false, errors: { amount: 'unreadable' } })
    expect(negative).toEqual({ ok: false, errors: { amount: 'negative' } })
  })

  it('accepts an amount of zero — a value somebody chose', () => {
    expect(
      validateEntryForm(values({ amount: { status: 'valid', cents: cents(0) } }), { categories })
        .ok,
    ).toBe(true)
  })

  it('refuses a category of another type, and one that does not exist', () => {
    expect(validateEntryForm(values({ categoryId: incomeCategory }), { categories })).toEqual({
      ok: false,
      errors: { categoryId: 'required' },
    })
    expect(
      validateEntryForm(values({ categoryId: 'ghost' as CategoryId }), { categories }),
    ).toEqual({ ok: false, errors: { categoryId: 'required' } })
  })

  it('reads savings as once, whatever the hidden field holds', () => {
    const entry = valid({
      type: 'savings',
      categoryId: SYSTEM_CATEGORY_IDS.savings,
      repeat: 'monthly',
      endMonth: m('2026-01'),
    })
    expect(entry).toMatchObject({ repeat: 'once', endMonth: null })
  })

  it('drops the end of an entry that does not repeat', () => {
    expect(valid({ endMonth: m('2027-01') }).endMonth).toBeNull()
  })

  it('refuses an end before the month the rule starts in', () => {
    const result = validateEntryForm(values({ repeat: 'monthly', endMonth: m('2026-06') }), {
      categories,
    })
    expect(result).toEqual({ ok: false, errors: { endMonth: 'beforeStart' } })
    expect(valid({ repeat: 'monthly', endMonth: m('2026-07') }).endMonth).toBe('2026-07')
  })

  it("keeps a rule month's date in that month while it repeats, and frees it on conversion", () => {
    const moved = { date: d('2026-08-02'), repeat: 'monthly' as const }
    expect(validateEntryForm(values(moved), { categories, ruleMonth: m('2026-07') })).toEqual({
      ok: false,
      errors: { date: 'outsideMonth' },
    })
    expect(
      validateEntryForm(values({ ...moved, repeat: 'once' }), {
        categories,
        ruleMonth: m('2026-07'),
      }).ok,
    ).toBe(true)
  })

  it("measures a rule month's end from that month, not from its date", () => {
    const result = validateEntryForm(
      values({ repeat: 'monthly', date: d('2026-09-05'), endMonth: m('2026-09') }),
      { categories, ruleMonth: m('2026-10') },
    )
    expect(result).toEqual({ ok: false, errors: { date: 'outsideMonth', endMonth: 'beforeStart' } })
  })
})

describe('defaultEntryDate', () => {
  it("is today in today's month, and the first day of any other", () => {
    expect(defaultEntryDate(m('2026-07'), d('2026-07-16'))).toBe('2026-07-16')
    expect(defaultEntryDate(m('2026-09'), d('2026-07-16'))).toBe('2026-09-01')
  })
})

describe('endMonthOptions', () => {
  it('runs from the start to the horizon', () => {
    expect(endMonthOptions(m('2026-10'), m('2026-12'), null)).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
    ])
  })

  it('keeps a stored end before the start on the list, so the field can show it', () => {
    expect(endMonthOptions(m('2026-11'), m('2026-12'), m('2026-09'))).toEqual([
      '2026-09',
      '2026-11',
      '2026-12',
    ])
  })

  it('reaches a stored end past the horizon, and is empty past it', () => {
    expect(endMonthOptions(m('2026-12'), m('2026-12'), m('2027-02'))).toEqual([
      '2026-12',
      '2027-01',
      '2027-02',
    ])
    expect(endMonthOptions(m('2027-01'), m('2026-12'), null)).toEqual([])
  })
})

describe('monthsCovered', () => {
  it('counts both ends', () => {
    expect(monthsCovered(m('2026-12'), m('2027-06'))).toBe(7)
    expect(monthsCovered(m('2026-12'), m('2026-12'))).toBe(1)
  })
})

describe('overrideFor', () => {
  it('keeps only what differs from the rule', () => {
    const { template } = makeRecurrence()
    expect(overrideFor(template, { ...template, amount: cents(5) })).toEqual({
      override: { amount: 5 },
    })
    expect(overrideFor(template, { ...template })).toEqual({ override: {} })
  })
})

describe('planSave', () => {
  describe('a new entry', () => {
    it('saves Entrada and Despesa once as a single entry', () => {
      expect(planSave(undefined, valid())).toEqual({
        action: 'createEntry',
        kind: 'expense',
        draft: {
          date: '2026-07-16',
          name: 'Groceries',
          amount: 51230,
          categoryId: expenseCategory,
        },
      })
      expect(
        planSave(undefined, valid({ type: 'income', categoryId: incomeCategory })),
      ).toMatchObject({
        action: 'createEntry',
        kind: 'income',
      })
    })

    it('saves every month as a rule from the date’s month, on its day', () => {
      expect(
        planSave(
          undefined,
          valid({ repeat: 'monthly', date: d('2026-12-05'), endMonth: m('2027-06') }),
        ),
      ).toEqual({
        action: 'createRule',
        draft: {
          kind: 'expense',
          startMonth: '2026-12',
          endMonth: '2027-06',
          template: { name: 'Groceries', day: 5, amount: 51230, categoryId: expenseCategory },
        },
      })
    })

    it('saves Guardou as a confirmed savings entry with no goal', () => {
      const plan = planSave(
        undefined,
        valid({ type: 'savings', categoryId: SYSTEM_CATEGORY_IDS.savings }),
      )
      expect(plan).toEqual({
        action: 'createSavingsEntry',
        draft: {
          date: '2026-07-16',
          name: 'Groceries',
          amount: 51230,
          categoryId: SYSTEM_CATEGORY_IDS.savings,
          confirmed: true,
        },
      })
    })
  })

  describe('a stored entry', () => {
    const entry = makeExpense({
      id: 'e1' as Uuid,
      date: d('2026-08-12'),
      name: 'Netflix',
      amount: cents(5590),
    })
    const target: EditTarget = {
      kind: 'expense',
      row: { source: 'entry', date: entry.date, entry },
    }
    const same = {
      date: entry.date,
      name: 'Netflix',
      amount: { status: 'valid' as const, cents: cents(5590) },
    }

    it('changes only what was edited', () => {
      expect(planSave(target, valid({ ...same, name: 'Netflix 4K' }))).toEqual({
        action: 'updateEntry',
        kind: 'expense',
        month: '2026-08',
        id: 'e1',
        changes: { name: 'Netflix 4K' },
        toRule: null,
      })
    })

    it('does nothing when nothing changed', () => {
      expect(planSave(target, valid(same))).toBeNull()
    })

    it('converts to a rule from the month of its (new) date', () => {
      expect(
        planSave(target, valid({ ...same, repeat: 'monthly', endMonth: m('2027-01') })),
      ).toMatchObject({ changes: {}, toRule: { month: '2026-08', endMonth: '2027-01' } })
      expect(
        planSave(target, valid({ ...same, date: d('2026-09-12'), repeat: 'monthly' })),
      ).toMatchObject({
        changes: { date: '2026-09-12' },
        toRule: { month: '2026-09', endMonth: null },
      })
    })

    it('edits an income the same way', () => {
      const income = makeIncome({ id: 'i1' as Uuid })
      const plan = planSave(
        { kind: 'income', row: { source: 'entry', date: income.date, entry: income } },
        valid({
          type: 'income',
          categoryId: incomeCategory,
          date: income.date,
          name: 'Bonus',
          amount: { status: 'valid', cents: income.amount },
        }),
      )
      expect(plan).toMatchObject({
        action: 'updateEntry',
        kind: 'income',
        changes: { name: 'Bonus' },
      })
    })
  })

  describe('a savings entry', () => {
    const entry = makeSavingsEntry({ id: 's1' as Uuid })
    const target: EditTarget = { kind: 'savings', entry }
    const same = {
      type: 'savings' as const,
      categoryId: entry.categoryId,
      date: entry.date,
      name: entry.name,
      amount: { status: 'valid' as const, cents: entry.amount },
    }

    it('updates what changed, and nothing when nothing did', () => {
      expect(
        planSave(target, valid({ ...same, amount: { status: 'valid', cents: cents(1) } })),
      ).toEqual({
        action: 'updateSavingsEntry',
        month: entry.month,
        id: 's1',
        changes: { amount: 1 },
      })
      expect(planSave(target, valid(same))).toBeNull()
    })
  })

  describe("a rule's month", () => {
    const rule = makeRecurrence({
      id: 'r1' as Uuid,
      startMonth: m('2026-07'),
      template: { name: 'Rent', day: 5, amount: cents(240000), categoryId: expenseCategory },
    })
    const asIs = (month: string) => ({
      date: d(`${month}-05`),
      name: 'Rent',
      amount: { status: 'valid' as const, cents: cents(240000) },
      repeat: 'monthly' as const,
    })

    it('does nothing when nothing changed', () => {
      expect(
        planSave(occurrenceTarget(rule, m('2026-12')), valid(asIs('2026-12'), m('2026-12'))),
      ).toBeNull()
    })

    it('moves only the end without asking', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid({ ...asIs('2026-12'), endMonth: m('2027-06') }, m('2026-12')),
      )
      expect(plan).toEqual({
        action: 'editRule',
        ruleId: 'r1',
        month: '2026-12',
        edits: null,
        endMonth: '2027-06',
        openedEnd: null,
        scope: 'none',
      })
    })

    it('asks the scope of an edit past the first month', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid(
          { ...asIs('2026-12'), amount: { status: 'valid', cents: cents(255000) } },
          m('2026-12'),
        ),
      )
      expect(plan).toEqual({
        action: 'editRule',
        ruleId: 'r1',
        month: '2026-12',
        edits: { amount: 255000 },
        endMonth: undefined,
        openedEnd: null,
        scope: 'ask',
      })
    })

    it('edits the whole rule at its first month, without asking', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-07')),
        valid({ ...asIs('2026-07'), date: d('2026-07-10') }, m('2026-07')),
      )
      expect(plan).toMatchObject({ edits: { day: 10 }, scope: 'whole' })
    })

    it('converts to a single entry, carrying the edits made with it', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid({ ...asIs('2026-12'), repeat: 'once', name: 'Last rent' }, m('2026-12')),
      )
      expect(plan).toEqual({
        action: 'convertToEntry',
        kind: 'expense',
        ruleId: 'r1',
        month: '2026-12',
        changes: { name: 'Last rent' },
      })
    })

    it("compares against the month's override, not the rule's template", () => {
      const overridden: Recurrence = {
        ...rule,
        exceptions: { [m('2026-12')]: { override: { amount: cents(255000) } } },
      }
      const plan = planSave(
        occurrenceTarget(overridden, m('2026-12')),
        valid(
          { ...asIs('2026-12'), amount: { status: 'valid', cents: cents(255000) } },
          m('2026-12'),
        ),
      )
      expect(plan).toBeNull()
    })
  })
})

describe('templateEdits', () => {
  const rule = makeRecurrence({
    id: 'r31' as Uuid,
    startMonth: m('2026-01'),
    template: { name: 'Rent', day: 31, amount: cents(100), categoryId: expenseCategory },
  })
  const february = occurrenceTarget(rule, m('2026-02'))
  if (february.kind === 'savings' || february.row.source !== 'rule') throw new Error('fixture')
  const occurrence = february.row.occurrence
  const asShown = {
    date: d('2026-02-28'),
    name: 'Rent',
    amount: { status: 'valid' as const, cents: cents(100) },
    repeat: 'monthly' as const,
  }

  it("does not read a clamped day back as the rule's day", () => {
    expect(templateEdits(occurrence, valid({ ...asShown, name: 'Home' }, m('2026-02')))).toEqual({
      name: 'Home',
    })
  })

  it('takes the day only when the date moved', () => {
    expect(
      templateEdits(occurrence, valid({ ...asShown, date: d('2026-02-20') }, m('2026-02'))),
    ).toEqual({ day: 20 })
  })

  it('moves only the end of a clamped month without asking', () => {
    expect(
      planSave(february, valid({ ...asShown, endMonth: m('2026-06') }, m('2026-02'))),
    ).toMatchObject({ edits: null, endMonth: '2026-06', scope: 'none' })
  })

  it('carries only what the form changed, not the override it opened with', () => {
    const overridden: Recurrence = {
      ...rule,
      exceptions: { [m('2026-03')]: { override: { amount: cents(150) } } },
    }
    const march = occurrenceTarget(overridden, m('2026-03'))
    const plan = planSave(
      march,
      valid(
        {
          ...asShown,
          date: d('2026-03-31'),
          name: 'Home',
          amount: { status: 'valid', cents: cents(150) },
        },
        m('2026-03'),
      ),
    )
    expect(plan).toMatchObject({ edits: { name: 'Home' }, scope: 'ask' })
    expect(plan?.action === 'editRule' && plan.edits).toEqual({ name: 'Home' })
  })
})

describe('conversionOf', () => {
  const rule = makeRecurrence({ startMonth: m('2026-01') })
  const entry = makeExpense()
  const single: EditTarget = { kind: 'expense', row: { source: 'entry', date: entry.date, entry } }

  it('is to a rule when a single entry repeats, and to an entry when a month stops', () => {
    expect(conversionOf(single, 'monthly')).toBe('toRule')
    expect(conversionOf(single, 'once')).toBeNull()
    expect(conversionOf(occurrenceTarget(rule, m('2026-03')), 'once')).toBe('toEntry')
    expect(conversionOf(occurrenceTarget(rule, m('2026-03')), 'monthly')).toBeNull()
  })

  it('never applies to a new entry or a savings entry', () => {
    expect(conversionOf(undefined, 'monthly')).toBeNull()
    expect(conversionOf({ kind: 'savings', entry: makeSavingsEntry() }, 'monthly')).toBeNull()
  })
})

describe('formValuesOf', () => {
  const today = d('2026-07-16')

  it('opens a new entry as an expense, once, dated in the month on screen', () => {
    expect(formValuesOf(undefined, m('2026-07'), today)).toEqual({
      type: 'expense',
      amount: { status: 'empty' },
      categoryId: null,
      date: '2026-07-16',
      name: '',
      repeat: 'once',
      endMonth: null,
      cardId: null,
      description: '',
      payment: 'upfront',
      installmentCount: 12,
    })
    expect(formValuesOf(undefined, m('2026-09'), today).date).toBe('2026-09-01')
  })

  it('opens a stored entry and a savings entry with their own values, once', () => {
    const entry = makeIncome()
    expect(
      formValuesOf(
        { kind: 'income', row: { source: 'entry', date: entry.date, entry } },
        entry.month,
        today,
      ),
    ).toEqual({
      type: 'income',
      amount: { status: 'valid', cents: entry.amount },
      categoryId: entry.categoryId,
      date: entry.date,
      name: entry.name,
      repeat: 'once',
      endMonth: null,
      cardId: null,
      description: '',
      payment: 'upfront',
      installmentCount: 12,
    })
    const saved = makeSavingsEntry()
    expect(formValuesOf({ kind: 'savings', entry: saved }, saved.month, today)).toMatchObject({
      type: 'savings',
      name: saved.name,
    })
  })

  it("opens a rule's month with that month's template, repeating, and the rule's end", () => {
    const rule = makeRecurrence({
      startMonth: m('2026-01'),
      endMonth: m('2026-12'),
      exceptions: { [m('2026-03')]: { override: { amount: cents(7) } } },
    })
    expect(formValuesOf(occurrenceTarget(rule, m('2026-03')), m('2026-03'), today)).toEqual({
      type: 'expense',
      amount: { status: 'valid', cents: 7 },
      categoryId: rule.template.categoryId,
      date: '2026-03-01',
      name: 'Rent',
      repeat: 'monthly',
      endMonth: '2026-12',
      cardId: null,
      description: '',
      payment: 'upfront',
      installmentCount: 12,
    })
  })
})

describe('"Adicionar detalhes" — card and note', () => {
  const nubank = 'nubank' as CardId

  it('keeps a card only on an expense, and a note trimmed only when filled', () => {
    expect(valid({ cardId: nubank, description: '  Gift  ' })).toMatchObject({
      cardId: nubank,
      description: 'Gift',
    })
    const income = valid({ type: 'income', categoryId: incomeCategory, cardId: nubank })
    expect('cardId' in income).toBe(false)
    expect('description' in valid({ description: '   ' })).toBe(false)
  })

  it('creates a single expense, a rule and a savings entry with what applies to each', () => {
    expect(planSave(undefined, valid({ cardId: nubank, description: 'Gift' }))).toMatchObject({
      action: 'createEntry',
      kind: 'expense',
      draft: { cardId: nubank, description: 'Gift' },
    })
    expect(
      planSave(undefined, valid({ repeat: 'monthly', cardId: nubank, description: 'Family' })),
    ).toMatchObject({
      action: 'createRule',
      draft: { template: { cardId: nubank, description: 'Family' } },
    })
    const savings = planSave(
      undefined,
      valid({ type: 'savings', categoryId: SYSTEM_CATEGORY_IDS.savings, description: 'Fund' }),
    )
    expect(savings).toMatchObject({ draft: { description: 'Fund' } })
  })

  it('clears a stored entry’s card and note with undefined, and opens them back', () => {
    const entry = makeExpense({ id: 'e1' as Uuid, cardId: nubank, description: 'Gift' })
    const target: EditTarget = {
      kind: 'expense',
      row: { source: 'entry', date: entry.date, entry },
    }
    expect(formValuesOf(target, entry.month, d('2026-07-16'))).toMatchObject({
      cardId: nubank,
      description: 'Gift',
    })
    const plan = planSave(
      target,
      valid({
        date: entry.date,
        name: entry.name,
        amount: { status: 'valid', cents: entry.amount },
        categoryId: entry.categoryId,
      }),
    )
    expect(plan).toMatchObject({ action: 'updateEntry' })
    const changes = plan?.action === 'updateEntry' ? plan.changes : {}
    expect(changes).toEqual({ cardId: undefined, description: undefined })
    expect('cardId' in changes && 'description' in changes).toBe(true)
  })

  describe("a rule's month", () => {
    const rule = makeRecurrence({
      id: 'r1' as Uuid,
      startMonth: m('2026-07'),
      template: {
        name: 'Phone',
        day: 5,
        amount: cents(9900),
        categoryId: expenseCategory,
        cardId: nubank,
        description: 'Family plan',
      },
    })
    const asIs = {
      date: d('2026-12-05'),
      name: 'Phone',
      amount: { status: 'valid' as const, cents: cents(9900) },
      repeat: 'monthly' as const,
      cardId: nubank,
      description: 'Family plan',
    }

    it('"Só <mês>" that takes the card and note away clears them with null', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid({ ...asIs, cardId: null, description: '' }, m('2026-12')),
      )
      if (plan?.action !== 'editRule' || plan.edits === null) throw new Error('no edit')
      const template = withEdits(rule.template, plan.edits)
      expect('cardId' in template).toBe(false)
      expect('description' in template).toBe(false)
      expect(overrideFor(rule.template, template)).toEqual({
        override: { cardId: null, description: null },
      })
      expect(template).toEqual({
        name: 'Phone',
        day: 5,
        amount: 9900,
        categoryId: expenseCategory,
      })
    })

    it('changes the card of one month as a plain override', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid({ ...asIs, cardId: 'itau' as CardId }, m('2026-12')),
      )
      if (plan?.action !== 'editRule' || plan.edits === null) throw new Error('no edit')
      expect(overrideFor(rule.template, withEdits(rule.template, plan.edits))).toEqual({
        override: { cardId: 'itau' },
      })
    })

    it('opens a month whose override cleared the card with no card', () => {
      const cleared: Recurrence = {
        ...rule,
        exceptions: { [m('2026-12')]: { override: { cardId: null } } },
      }
      expect(
        formValuesOf(occurrenceTarget(cleared, m('2026-12')), m('2026-12'), d('2026-12-01')),
      ).toMatchObject({ cardId: null, description: 'Family plan' })
      expect(
        planSave(
          occurrenceTarget(cleared, m('2026-12')),
          valid({ ...asIs, cardId: null }, m('2026-12')),
        ),
      ).toBeNull()
    })

    it('converts to a single entry carrying the card, unless the form took it away', () => {
      const plan = planSave(
        occurrenceTarget(rule, m('2026-12')),
        valid({ ...asIs, repeat: 'once', cardId: null }, m('2026-12')),
      )
      expect(plan).toEqual({
        action: 'convertToEntry',
        kind: 'expense',
        ruleId: 'r1',
        month: '2026-12',
        changes: { cardId: undefined },
      })
    })
  })
})

describe('Parcelado', () => {
  const NUBANK = 'nubank' as CardId
  const parcelado = { cardId: NUBANK, payment: 'installments' as const, installmentCount: 12 }

  it('applies only to an expense, once, on a card', () => {
    expect(paysInInstallments(values(parcelado))).toBe(true)
    expect(paysInInstallments(values({ ...parcelado, cardId: null }))).toBe(false)
    expect(paysInInstallments(values({ ...parcelado, repeat: 'monthly' }))).toBe(false)
    expect(paysInInstallments(values({ ...parcelado, type: 'income' }))).toBe(false)
    expect(paysInInstallments(values({ ...parcelado, payment: 'upfront' }))).toBe(false)
  })

  it('saves a plan — not an expense — with the category, the day and the first month', () => {
    const entry = valid({ ...parcelado, description: ' gift ' })
    expect(entry.installmentCount).toBe(12)
    expect(planSave(undefined, entry)).toEqual({
      action: 'createInstallment',
      draft: {
        name: 'Groceries',
        cardId: NUBANK,
        categoryId: expenseCategory,
        day: 16,
        totalInstallments: 12,
        amountPerInstallment: cents(51230),
        startMonth: m('2026-07'),
        description: 'gift',
      },
    })
  })

  it('drops the count when Parcelado does not apply', () => {
    expect(valid({ ...parcelado, repeat: 'monthly' }).installmentCount).toBeUndefined()
    expect(planSave(undefined, valid({ ...parcelado, cardId: null }))?.action).toBe('createEntry')
  })

  describe('editing a plan from one of its months', () => {
    const plan = makeInstallment({
      id: 'laptop' as Uuid,
      startMonth: m('2026-08'),
      day: 10,
      cardId: NUBANK,
      description: 'gift',
    })
    const occurrence = installmentOccurrence(plan, m('2026-10'))
    if (occurrence === null) throw new Error('no occurrence')
    const target: EditTarget = {
      kind: 'expense',
      row: { source: 'installment', date: occurrence.date, occurrence },
    }

    it('opens with the plan, at this month’s date, Parcelado', () => {
      expect(formValuesOf(target, m('2026-10'), d('2026-12-19'))).toEqual({
        type: 'expense',
        amount: { status: 'valid', cents: plan.amountPerInstallment },
        categoryId: plan.categoryId,
        date: d('2026-10-10'),
        name: 'Laptop',
        repeat: 'once',
        endMonth: null,
        cardId: NUBANK,
        description: 'gift',
        payment: 'installments',
        installmentCount: 12,
      })
      expect(conversionOf(target, 'once')).toBeNull()
    })

    function save(overrides: Partial<EntryFormValues>) {
      const opened = formValuesOf(target, m('2026-10'), d('2026-12-19'))
      const result = validateEntryForm({ ...opened, ...overrides }, { categories })
      if (!result.ok) throw new Error('invalid')
      return planSave(target, result.entry)
    }

    it('changes nothing when nothing moved', () => {
      expect(save({})).toBeNull()
    })

    it('writes only the fields that changed, to the whole plan', () => {
      expect(save({ name: 'Notebook', installmentCount: 10, description: '' })).toEqual({
        action: 'updateInstallment',
        installment: plan,
        changes: { name: 'Notebook', totalInstallments: 10, description: undefined },
      })
    })

    it('moves the first month by as many months as this one moved, and takes the new day', () => {
      expect(save({ date: d('2026-11-05') })).toEqual({
        action: 'updateInstallment',
        installment: plan,
        changes: { startMonth: m('2026-09'), day: 5 },
      })
    })

    it('saves the amount as the instalment’s', () => {
      expect(save({ amount: { status: 'valid', cents: cents(100) } })).toMatchObject({
        changes: { amountPerInstallment: cents(100) },
      })
    })
  })
})
