import { DEFAULT_CATEGORIES } from './categories'
import type { DomainState } from './invariants'

/**
 * Whether there is anything here a person put in — what decides if replacing
 * it is worth offering a backup for. The categories a fresh install starts with
 * do not count until one of them is changed; the horizon never does, since the
 * app sets one by itself.
 */
export function hasUserData(state: Omit<DomainState, 'horizon'>): boolean {
  const months = [state.incomes, state.expenses, state.savingsEntries, state.cardBills]
  return (
    months.some((byMonth) => Object.values(byMonth).some((rows) => rows.length > 0)) ||
    state.recurrences.length > 0 ||
    state.installments.length > 0 ||
    state.goals.length > 0 ||
    state.creditCards.length > 0 ||
    JSON.stringify(state.categories) !== JSON.stringify(DEFAULT_CATEGORIES)
  )
}
