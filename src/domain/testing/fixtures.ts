import type { IsoDate, Timestamp } from '../date'
import type {
  CardId,
  Category,
  Expense,
  Goal,
  Income,
  Installment,
  Recurrence,
  SavingsEntry,
} from '../entities'
import { SYSTEM_CATEGORY_IDS } from '../entities'
import type { Uuid } from '../ids'
import type { Cents } from '../money'
import type { Month } from '../month'

/**
 * Hand-built fixtures for the validator and the stores.
 *
 * Same principle as `arbitraries.ts`: an entry is a dozen fields, most of them
 * required and none of them the point of the test asserting on it. Written out
 * per test file, the required set drifts — every field added to an entry is a
 * sweep through every fixture, and the one that gets missed is the one the
 * compiler cannot see because it was cast.
 *
 * These are deliberately valid by default. A test that wants a violation
 * overrides exactly the field it is about, which is then the only unusual
 * thing in the fixture.
 */

const MONTH = '2026-08' as Month
/** The 5th of the entry's month, so a fixture moved to another month stays valid. */
const dateFor = (month: Month = MONTH) => `${month}-05` as IsoDate
const NOW = '2026-08-05T12:00:00.000Z' as Timestamp

/**
 * The three protected categories invariant 4 demands — one per type — as a
 * fresh array per call, so a test that mutates one does not leak into the next.
 */
export function systemCategories(): Category[] {
  return Object.entries(SYSTEM_CATEGORY_IDS).map(([type, id], index) => ({
    id,
    type: type as Category['type'],
    color: 'brand-ink',
    icon: null,
    isSystem: true,
    order: index,
  }))
}

export function makeIncome(overrides: Partial<Income> = {}): Income {
  return {
    id: 'income-1' as Uuid,
    month: MONTH,
    date: dateFor(overrides.month),
    name: 'Salary',
    amount: 300000 as Cents,
    categoryId: SYSTEM_CATEGORY_IDS.income,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'expense-1' as Uuid,
    month: MONTH,
    date: dateFor(overrides.month),
    name: 'Lunch',
    amount: 2500 as Cents,
    categoryId: SYSTEM_CATEGORY_IDS.expense,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function makeSavingsEntry(overrides: Partial<SavingsEntry> = {}): SavingsEntry {
  return {
    id: 'savings-1' as Uuid,
    month: MONTH,
    date: dateFor(overrides.month),
    name: 'Reserve',
    amount: 50000 as Cents,
    categoryId: SYSTEM_CATEGORY_IDS.savings,
    confirmed: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'goal-1' as Uuid,
    name: 'Emergency fund',
    icon: 'shield',
    color: 'brand-ink',
    targetAmount: 1200000 as Cents,
    status: 'active',
    createdAt: NOW,
    ...overrides,
  }
}

export function makeRecurrence(overrides: Partial<Recurrence> = {}): Recurrence {
  const kind = overrides.kind ?? 'expense'
  return {
    id: 'recurrence-1' as Uuid,
    kind,
    startMonth: '2026-01' as Month,
    endMonth: null,
    template: {
      name: 'Rent',
      day: 1,
      amount: 100000 as Cents,
      categoryId: kind === 'income' ? SYSTEM_CATEGORY_IDS.income : SYSTEM_CATEGORY_IDS.expense,
    },
    exceptions: {},
    ...overrides,
  }
}

export function makeInstallment(overrides: Partial<Installment> = {}): Installment {
  return {
    id: 'installment-1' as Uuid,
    name: 'Laptop',
    cardId: 'card-1' as CardId,
    categoryId: SYSTEM_CATEGORY_IDS.expense,
    day: 10,
    totalInstallments: 12,
    amountPerInstallment: 20000 as Cents,
    startMonth: MONTH,
    ...overrides,
  }
}
