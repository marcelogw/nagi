import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from './categories'
import {
  CONTRIBUTION_CATEGORY_ID,
  contributionCategoryId,
  contributionChips,
  contributionPlaces,
  contributionValuesOf,
  validateContribution,
  type ContributionValues,
} from './contribution'
import type { IsoDate, Timestamp } from './date'
import { SYSTEM_CATEGORY_IDS, type Category } from './entities'
import type { Uuid } from './ids'
import type { Cents } from './money'
import { makeGoal, makeSavingsEntry } from './testing/fixtures'

const cents = (value: number) => value as Cents
const date = (value: string) => value as IsoDate
const TODAY = date('2026-07-14')
const goal = makeGoal({ id: 'goal-1' as Uuid, name: 'Trip' })
const other = makeGoal({ id: 'goal-2' as Uuid, name: 'Car' })

function placed(id: string, day: string, location: string, extra = {}) {
  return makeSavingsEntry({
    id: id as Uuid,
    goalId: goal.id,
    date: date(day),
    location,
    ...extra,
  })
}

function values(overrides: Partial<ContributionValues> = {}): ContributionValues {
  return {
    amount: { status: 'valid', cents: cents(25000) },
    location: '',
    yieldRate: '',
    ...overrides,
  }
}

describe('contributionChips', () => {
  it('offers 100, 250 and 500 and nothing to complete when much is missing', () => {
    expect(contributionChips(cents(900000))).toEqual([
      { amount: 10000, completes: false },
      { amount: 25000, completes: false },
      { amount: 50000, completes: false },
    ])
  })

  it('drops the amounts that overshoot and adds what is missing up to 2000', () => {
    expect(contributionChips(cents(30000))).toEqual([
      { amount: 10000, completes: false },
      { amount: 25000, completes: false },
      { amount: 30000, completes: true },
    ])
  })

  it('offers completing at exactly 2000, not above', () => {
    expect(contributionChips(cents(200000)).at(-1)).toEqual({ amount: 200000, completes: true })
    expect(contributionChips(cents(200001)).some((chip) => chip.completes)).toBe(false)
  })

  it('marks a quick amount that is exactly what is missing instead of repeating it', () => {
    expect(contributionChips(cents(25000))).toEqual([
      { amount: 10000, completes: false },
      { amount: 25000, completes: true },
    ])
  })

  it('offers only completing when less than 100 is missing', () => {
    expect(contributionChips(cents(4000))).toEqual([{ amount: 4000, completes: true }])
  })

  it('offers nothing when nothing is missing', () => {
    expect(contributionChips(cents(0))).toEqual([])
  })
})

describe('contributionPlaces', () => {
  it('lists each place once, most recent first, for this goal only', () => {
    const entries = [
      placed('a', '2026-03-12', 'Tesouro Selic'),
      placed('b', '2026-06-05', 'Conta Nubank'),
      placed('c', '2026-01-15', 'Tesouro Selic'),
      makeSavingsEntry({ id: 'd' as Uuid, goalId: other.id, location: 'CDB Inter' }),
      makeSavingsEntry({ id: 'e' as Uuid, goalId: goal.id }),
      placed('f', '2026-07-01', '   '),
    ]
    expect(contributionPlaces(goal, entries)).toEqual(['Conta Nubank', 'Tesouro Selic'])
  })

  it('breaks a same-day tie by when the entry was made', () => {
    const entries = [
      placed('a', '2026-06-05', 'Older', { createdAt: '2026-06-05T08:00:00.000Z' as Timestamp }),
      placed('b', '2026-06-05', 'Newer', { createdAt: '2026-06-05T09:00:00.000Z' as Timestamp }),
    ]
    expect(contributionPlaces(goal, entries)).toEqual(['Newer', 'Older'])
  })
})

describe('contributionValuesOf', () => {
  it('starts with no amount and the latest place and return', () => {
    const entries = [
      placed('a', '2026-03-12', 'Tesouro Selic', { yieldRate: '10,5% a.a.' }),
      placed('b', '2026-06-05', 'Conta Nubank', { yieldRate: '100% CDI' }),
    ]
    expect(contributionValuesOf(goal, entries, TODAY)).toEqual({
      amount: { status: 'empty' },
      location: 'Conta Nubank',
      yieldRate: '100% CDI',
    })
  })

  it('leaves the return blank when the latest place had none', () => {
    const entries = [
      placed('a', '2026-03-12', 'Tesouro Selic', { yieldRate: '10,5% a.a.' }),
      placed('b', '2026-06-05', 'Conta Nubank'),
    ]
    expect(contributionValuesOf(goal, entries, TODAY).yieldRate).toBe('')
  })

  it('skips a forecast and an entry dated after today, taking the last real one', () => {
    const entries = [
      placed('real', '2026-06-05', 'Conta Nubank', { yieldRate: '100% CDI' }),
      placed('forecast', '2026-07-01', 'Tesouro Selic', { confirmed: false }),
      placed('future', '2026-08-01', 'CDB Inter', { yieldRate: '110% CDI' }),
    ]
    expect(contributionValuesOf(goal, entries, TODAY)).toMatchObject({
      location: 'Conta Nubank',
      yieldRate: '100% CDI',
    })
  })

  it('counts a contribution made today', () => {
    const entries = [placed('today', TODAY, 'Conta Nubank')]
    expect(contributionValuesOf(goal, entries, TODAY).location).toBe('Conta Nubank')
  })

  it('starts blank when every placed entry is a forecast or still ahead', () => {
    const entries = [
      placed('forecast', '2026-07-01', 'Tesouro Selic', { confirmed: false }),
      placed('future', '2026-08-01', 'CDB Inter'),
    ]
    expect(contributionValuesOf(goal, entries, TODAY)).toMatchObject({
      location: '',
      yieldRate: '',
    })
  })

  it('starts blank for a goal with no place yet', () => {
    expect(contributionValuesOf(goal, [makeSavingsEntry({ goalId: goal.id })], TODAY)).toEqual({
      amount: { status: 'empty' },
      location: '',
      yieldRate: '',
    })
  })
})

describe('contributionCategoryId', () => {
  it('is objectives while it exists as a savings category', () => {
    expect(contributionCategoryId(DEFAULT_CATEGORIES)).toBe(CONTRIBUTION_CATEGORY_ID)
  })

  it('falls back to the savings system category when objectives is gone', () => {
    const without = DEFAULT_CATEGORIES.filter((c) => c.id !== CONTRIBUTION_CATEGORY_ID)
    expect(contributionCategoryId(without)).toBe(SYSTEM_CATEGORY_IDS.savings)
  })

  it('falls back when objectives is no longer a savings category', () => {
    const retyped: Category[] = DEFAULT_CATEGORIES.map((c) =>
      c.id === CONTRIBUTION_CATEGORY_ID ? { ...c, type: 'expense' } : c,
    )
    expect(contributionCategoryId(retyped)).toBe(SYSTEM_CATEGORY_IDS.savings)
  })
})

describe('validateContribution', () => {
  it('saves a confirmed entry named after the goal, linked to it, dated today', () => {
    const result = validateContribution(
      values({ location: '  Conta Nubank ', yieldRate: ' 100% CDI ' }),
      goal,
      DEFAULT_CATEGORIES,
      TODAY,
    )
    expect(result).toEqual({
      ok: true,
      draft: {
        name: 'Trip',
        date: TODAY,
        amount: 25000,
        categoryId: CONTRIBUTION_CATEGORY_ID,
        goalId: goal.id,
        confirmed: true,
        location: 'Conta Nubank',
        yieldRate: '100% CDI',
      },
    })
  })

  it('leaves a blank place and return off the entry', () => {
    const result = validateContribution(
      values({ location: '  ', yieldRate: '' }),
      goal,
      DEFAULT_CATEGORIES,
      TODAY,
    )
    expect(result.ok && result.draft).not.toHaveProperty('location')
    expect(result.ok && result.draft).not.toHaveProperty('yieldRate')
  })

  it.each([
    [{ status: 'empty' } as const, 'required'],
    [{ status: 'invalid' } as const, 'unreadable'],
    [{ status: 'valid', cents: cents(0) } as const, 'notPositive'],
    [{ status: 'valid', cents: cents(-100) } as const, 'notPositive'],
  ])('refuses amount %o as %s', (amount, error) => {
    expect(validateContribution(values({ amount }), goal, DEFAULT_CATEGORIES, TODAY)).toEqual({
      ok: false,
      errors: { amount: error },
    })
  })
})
