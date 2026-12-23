import { describe, expect, it } from 'vitest'
import { hasUserData } from './backup'
import { DEFAULT_CATEGORIES } from './categories'
import type { Month } from './month'
import { makeExpense, makeRecurrence } from './testing/fixtures'

const fresh = {
  categories: [...DEFAULT_CATEGORIES],
  creditCards: [],
  incomes: {},
  expenses: {},
  savingsEntries: {},
  cardBills: {},
  recurrences: [],
  installments: [],
  goals: [],
}
const MONTH = '2026-08' as Month

describe('hasUserData', () => {
  it('is false on a fresh install, and in a month emptied again', () => {
    expect(hasUserData(fresh)).toBe(false)
    expect(hasUserData({ ...fresh, expenses: { [MONTH]: [] } })).toBe(false)
  })

  it('is true once anything was recorded', () => {
    expect(hasUserData({ ...fresh, expenses: { [MONTH]: [makeExpense()] } })).toBe(true)
    expect(hasUserData({ ...fresh, recurrences: [makeRecurrence()] })).toBe(true)
  })

  it('is true when only a default category was changed', () => {
    const [first, ...rest] = DEFAULT_CATEGORIES
    expect(
      hasUserData({ ...fresh, categories: [{ ...first!, customLabel: 'Market' }, ...rest] }),
    ).toBe(true)
  })
})
