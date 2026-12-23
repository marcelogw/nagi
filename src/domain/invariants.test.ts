import { describe, expect, it } from 'vitest'
import type {
  Category,
  CategoryId,
  CardId,
  CreditCard,
  Expense,
  Goal,
  Installment,
  Recurrence,
  RecurrenceException,
  Income,
  SavingsEntry,
} from './entities'
import { SYSTEM_CATEGORY_IDS } from './entities'
import type { Cents } from './money'
import type { Month } from './month'
import type { Timestamp } from './date'
import type { Uuid } from './ids'
import { type DomainState, validate } from './invariants'
import {
  makeExpense,
  makeIncome,
  makeRecurrence,
  makeSavingsEntry,
  systemCategories as makeSystemCategories,
} from './testing/fixtures'

// Casts throughout: these are hand-built fixtures for a validator that exists
// specifically to catch data that never went through the domain's own
// parsers/guards (imported JSON, a hand-edited IndexedDB record) — the whole
// point is to construct values the compiler alone would not have allowed.
// HexColor carries no format invariant in Phase 1 (nothing in 03-domain-model
// checks it), so fixtures use a plain placeholder rather than a real hex
// value — `no-hardcoded-colour` applies to every src/**/*.ts file, tests
// included.
const month = (value: string) => value as Month
const cents = (value: number) => value as Cents
const uuid = (value: string) => value as Uuid
const timestamp = (value: string) => value as Timestamp
const PLACEHOLDER_COLOR = 'brand-ink'

/** One system category per type — invariant 4 wants all three, so every fixture starts from them. */
const systemCategories: Category[] = makeSystemCategories()

const groceriesCategory: Category = {
  id: 'groceries' as CategoryId,
  type: 'expense',
  color: PLACEHOLDER_COLOR,
  icon: 'shopping-cart',
  isSystem: false,
  order: 3,
}

const card: CreditCard = {
  id: 'nubank' as CardId,
  name: 'Nubank',
  color: PLACEHOLDER_COLOR,
  limit: cents(500000),
  order: 0,
}

function emptyState(): DomainState {
  return {
    categories: [...systemCategories],
    creditCards: [],
    incomes: {},
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    installments: [],
    goals: [],
    horizon: month('2026-12'),
  }
}

describe('validate — a well-formed empty state', () => {
  it('holds, since every invariant is vacuously satisfied except the system category', () => {
    expect(validate(emptyState())).toEqual({ ok: true })
  })
})

describe('invariant 1 — every Month key is well-formed', () => {
  it('rejects a malformed month key on the ledger record', () => {
    const state = emptyState()
    state.incomes = {
      [month('banana')]: [makeIncome({ id: uuid('i1'), month: month('banana') })],
    }

    const result = validate(state)

    expect(result.ok).toBe(false)
    expect(!result.ok && result.violations.some((v) => v.reason.includes('month'))).toBe(true)
  })
})

describe('invariant 2 — amounts are non-negative integers', () => {
  it('rejects a negative income amount', () => {
    const state = emptyState()
    const m = month('2026-07')
    state.incomes = { [m]: [makeIncome({ id: uuid('i1'), month: m, amount: cents(-100) })] }

    const result = validate(state)

    expect(result.ok).toBe(false)
  })
})

describe('invariant 3 — an entry categoryId resolves to a category of its own type', () => {
  it('rejects an expense filed under an unknown category', () => {
    const state = emptyState()
    const m = month('2026-07')
    const expense: Expense = makeExpense({
      id: uuid('e1'),
      month: m,
      categoryId: 'ghost' as CategoryId,
    })
    state.expenses = { [m]: [expense] }

    expect(validate(state).ok).toBe(false)
  })

  it('accepts an expense filed under a category that exists', () => {
    const state = emptyState()
    state.categories.push(groceriesCategory)
    const m = month('2026-07')
    const expense: Expense = makeExpense({
      id: uuid('e1'),
      month: m,
      categoryId: groceriesCategory.id,
    })
    state.expenses = { [m]: [expense] }

    expect(validate(state)).toEqual({ ok: true })
  })

  it('rejects an income filed under an unknown category', () => {
    const state = emptyState()
    const m = month('2026-07')
    state.incomes = { [m]: [makeIncome({ month: m, categoryId: 'ghost' as CategoryId })] }

    expect(validate(state).ok).toBe(false)
  })

  it('rejects a savings entry filed under an unknown category', () => {
    const state = emptyState()
    const m = month('2026-07')
    state.savingsEntries = {
      [m]: [makeSavingsEntry({ month: m, categoryId: 'ghost' as CategoryId })],
    }

    expect(validate(state).ok).toBe(false)
  })

  // The defect three system categories exist to make unrepresentable: with one
  // global `other`, an income landed on an expense category and the id still
  // resolved, so nothing reported it.
  it('rejects an income filed under an expense category, even though the id resolves', () => {
    const state = emptyState()
    state.categories.push(groceriesCategory)
    const m = month('2026-07')
    state.incomes = { [m]: [makeIncome({ month: m, categoryId: groceriesCategory.id })] }

    expect(validate(state).ok).toBe(false)
  })

  it('rejects a recurrence template filed under a category of the wrong kind', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        template: {
          name: 'Salary',
          day: 1,
          amount: cents(100000),
          categoryId: SYSTEM_CATEGORY_IDS.expense,
        },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  // An override replaces the template for one month, so the category it names
  // is the one that month expands into — it holds to the same rule.
  it('rejects an exception override whose category does not resolve', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        kind: 'expense',
        exceptions: { [month('2026-09')]: { override: { categoryId: 'other' as CategoryId } } },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects an exception override filed under a category of the wrong kind', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        kind: 'expense',
        exceptions: {
          [month('2026-09')]: { override: { categoryId: SYSTEM_CATEGORY_IDS.income } },
        },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })
})

describe('invariant 4 — exactly one system category per type', () => {
  it('rejects a state with no system category at all', () => {
    const state = emptyState()
    state.categories = [{ ...groceriesCategory, order: 0 }]

    expect(validate(state).ok).toBe(false)
  })

  it.each(['income', 'expense', 'savings'] as const)(
    'rejects a state missing the %s system category',
    (type) => {
      const state = emptyState()
      state.categories = systemCategories
        .filter((c) => c.type !== type)
        .map((c, index) => ({ ...c, order: index }))

      expect(validate(state).ok).toBe(false)
    },
  )

  it('rejects two system categories of the same type', () => {
    const state = emptyState()
    state.categories = [...systemCategories, { ...groceriesCategory, isSystem: true }]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects a system category whose id is not its type own', () => {
    const state = emptyState()
    state.categories = systemCategories.map((c) =>
      c.type === 'savings' ? { ...c, id: 'weird' as CategoryId } : c,
    )

    expect(validate(state).ok).toBe(false)
  })
})

describe('invariant 11 — the horizon is a well-formed month', () => {
  it('rejects a malformed horizon', () => {
    const state = emptyState()
    state.horizon = month('banana')

    expect(validate(state).ok).toBe(false)
  })

  it('accepts a well-formed one', () => {
    const state = emptyState()
    state.horizon = month('2027-01')

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariant 5 — order is contiguous from 0', () => {
  it('rejects a category order gap', () => {
    const state = emptyState()
    state.categories.push({ ...groceriesCategory, order: 9 })

    expect(validate(state).ok).toBe(false)
  })

  it('rejects a duplicate card order', () => {
    const state = emptyState()
    state.creditCards = [card, { ...card, id: 'itau' as CardId, order: 0 }]

    expect(validate(state).ok).toBe(false)
  })

  it('accepts contiguous card orders', () => {
    const state = emptyState()
    state.creditCards = [card, { ...card, id: 'itau' as CardId, order: 1 }]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariant 6 — a cardId resolves to an existing card', () => {
  it('rejects an expense charged to a card that does not exist', () => {
    const state = emptyState()
    const m = month('2026-07')
    state.expenses = { [m]: [makeExpense({ month: m, cardId: 'ghost' as CardId })] }

    expect(validate(state).ok).toBe(false)
  })

  it('accepts an expense charged to a card that exists', () => {
    const state = emptyState()
    state.creditCards = [card]
    const m = month('2026-07')
    state.expenses = { [m]: [makeExpense({ month: m, cardId: card.id })] }

    expect(validate(state)).toEqual({ ok: true })
  })

  it('accepts an expense with no card at all — the field is optional', () => {
    const state = emptyState()
    const m = month('2026-07')
    state.expenses = { [m]: [makeExpense({ month: m })] }

    expect(validate(state)).toEqual({ ok: true })
  })

  it('rejects a recurrence template charged to a card that does not exist', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        template: {
          name: 'Streaming',
          day: 1,
          amount: cents(1500),
          categoryId: SYSTEM_CATEGORY_IDS.expense,
          cardId: 'ghost' as CardId,
        },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects an exception override charged to a card that does not exist', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        exceptions: { [month('2026-09')]: { override: { cardId: 'ghost' as CardId } } },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects an installment against a card that does not exist', () => {
    const state = emptyState()
    const installment: Installment = {
      id: uuid('p1'),
      name: 'Sofa',
      cardId: 'ghost' as CardId,
      categoryId: SYSTEM_CATEGORY_IDS.expense,
      day: 1,
      totalInstallments: 10,
      amountPerInstallment: cents(5000),
      startMonth: month('2026-07'),
    }
    state.installments = [installment]

    expect(validate(state).ok).toBe(false)
  })
})

describe('invariant 7 — totalInstallments is between 2 and 48', () => {
  it.each([1, 0, -1, 49, 1.5])('rejects %i', (totalInstallments) => {
    const state = emptyState()
    state.creditCards = [card]
    state.installments = [
      {
        id: uuid('p1'),
        name: 'Sofa',
        cardId: card.id,
        categoryId: SYSTEM_CATEGORY_IDS.expense,
        day: 1,
        totalInstallments,
        amountPerInstallment: cents(5000),
        startMonth: month('2026-07'),
      },
    ]

    expect(validate(state).ok).toBe(false)
  })

  it.each([2, 48, 12])('accepts %i', (totalInstallments) => {
    const state = emptyState()
    state.creditCards = [card]
    state.installments = [
      {
        id: uuid('p1'),
        name: 'Sofa',
        cardId: card.id,
        categoryId: SYSTEM_CATEGORY_IDS.expense,
        day: 1,
        totalInstallments,
        amountPerInstallment: cents(5000),
        startMonth: month('2026-07'),
      },
    ]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariants 3 and 14 over an installment plan — an expense category and a day', () => {
  const plan = (overrides: Partial<Installment>): Installment => ({
    id: uuid('p1'),
    name: 'Sofa',
    cardId: card.id,
    categoryId: SYSTEM_CATEGORY_IDS.expense,
    day: 10,
    totalInstallments: 10,
    amountPerInstallment: cents(5000),
    startMonth: month('2026-07'),
    ...overrides,
  })
  const withPlan = (installment: Installment) => {
    const state = emptyState()
    state.creditCards = [card]
    state.installments = [installment]
    return state
  }

  it('accepts an expense category and a day from 1 to 31', () => {
    expect(validate(withPlan(plan({ day: 1 })))).toEqual({ ok: true })
    expect(validate(withPlan(plan({ day: 31 })))).toEqual({ ok: true })
  })

  it('rejects a category that does not exist', () => {
    expect(validate(withPlan(plan({ categoryId: 'ghost' as CategoryId }))).ok).toBe(false)
  })

  it('rejects an income category', () => {
    expect(validate(withPlan(plan({ categoryId: SYSTEM_CATEGORY_IDS.income }))).ok).toBe(false)
  })

  it.each([0, 32, 1.5, -1])('rejects day %s', (day) => {
    expect(validate(withPlan(plan({ day })))).toMatchObject({
      ok: false,
      violations: [expect.objectContaining({ entity: 'Installment' })],
    })
  })

  it('rejects a plan with no day', () => {
    const { day: _day, ...noDay } = plan({})
    expect(validate(withPlan(noDay as Installment)).ok).toBe(false)
  })
})

describe('invariant 8 — a closed Recurrence has endMonth >= startMonth', () => {
  it('rejects an endMonth before startMonth', () => {
    const state = emptyState()
    const recurrence: Recurrence = makeRecurrence({
      id: uuid('r1'),
      kind: 'income',
      startMonth: month('2026-07'),
      endMonth: month('2026-06'),
    })
    state.recurrences = [recurrence]

    expect(validate(state).ok).toBe(false)
  })

  it('accepts an open-ended recurrence (endMonth null)', () => {
    const state = emptyState()
    const recurrence: Recurrence = makeRecurrence({
      id: uuid('r1'),
      kind: 'income',
      startMonth: month('2026-07'),
      endMonth: null,
    })
    state.recurrences = [recurrence]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariant 12 — every exception key sits inside its rule’s range', () => {
  // `setException` refuses such a key, but an import or a hand-edited record
  // does not go through it.
  it('rejects an exception in a month the rule does not cover', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: month('2026-06'),
        exceptions: { [month('2026-07')]: { skip: true } },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  // `covers` throws on a malformed month; validate must report, not throw.
  it('reports a malformed exception key rather than throwing', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: null,
        exceptions: { [month('2026-13')]: { skip: true } },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('accepts an exception inside the range', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: month('2026-06'),
        exceptions: { [month('2026-06')]: { skip: true } },
      }),
    ]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariant 13 — an exception is a skip or an override, and names no undefined key', () => {
  it('rejects an exception that is both a skip and an override', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: null,
        exceptions: {
          [month('2026-04')]: {
            skip: true,
            override: { name: 'Bonus' },
          } as unknown as RecurrenceException,
        },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects an override that sets a key to undefined', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: null,
        exceptions: { [month('2026-04')]: { override: { amount: undefined } } },
      }),
    ]

    expect(validate(state).ok).toBe(false)
  })

  it('accepts a plain skip and a plain override', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        endMonth: null,
        exceptions: {
          [month('2026-04')]: { skip: true },
          [month('2026-05')]: { override: { name: 'Bonus' } },
        },
      }),
    ]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('invariant 13 — an override clears only an optional field', () => {
  const withOverride = (override: RecurrenceException) => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        startMonth: month('2026-03'),
        template: {
          name: 'Rent',
          day: 5,
          amount: cents(240000),
          categoryId: SYSTEM_CATEGORY_IDS.expense,
          description: 'Apartment',
        },
        exceptions: { [month('2026-04')]: override },
      }),
    ]
    return state
  }

  it('accepts a month that drops its card and its note', () => {
    expect(validate(withOverride({ override: { cardId: null, description: null } }))).toEqual({
      ok: true,
    })
  })

  it('reads a null card on an income rule as no card (invariant 16)', () => {
    const state = emptyState()
    state.recurrences = [
      makeRecurrence({
        id: uuid('r1'),
        kind: 'income',
        startMonth: month('2026-03'),
        exceptions: { [month('2026-04')]: { override: { cardId: null } } },
      }),
    ]
    expect(validate(state)).toEqual({ ok: true })
  })

  it('rejects a month that clears a required field', () => {
    for (const key of ['name', 'day', 'amount', 'categoryId', 'tagIds']) {
      const override = { [key]: null } as unknown as RecurrenceException
      expect(validate(withOverride({ override } as RecurrenceException)).ok, key).toBe(false)
    }
  })
})

describe('invariant 14 — a rule’s day is an integer from 1 to 31', () => {
  const withDay = (day: unknown, overrideDay?: unknown) => {
    const state = emptyState()
    const base = makeRecurrence({ id: uuid('r1'), startMonth: month('2026-03') })
    state.recurrences = [
      {
        ...base,
        template: { ...base.template, day: day as number },
        exceptions:
          overrideDay === undefined
            ? {}
            : { [month('2026-04')]: { override: { day: overrideDay as number } } },
      },
    ]
    return validate(state)
  }

  it.each([1, 15, 31])('accepts day %o', (day) => {
    expect(withDay(day)).toEqual({ ok: true })
  })

  it.each([0, 32, 1.5, -1, '5', null, undefined])('rejects day %o on the template', (day) => {
    expect(withDay(day).ok).toBe(false)
  })

  it.each([0, 32, 2.5])('rejects day %o on an override', (day) => {
    expect(withDay(10, day).ok).toBe(false)
  })

  it('accepts an override that moves one month to another valid day', () => {
    expect(withDay(10, 28)).toEqual({ ok: true })
  })
})

describe('invariant 9 — SavingsEntry.goalId, when present, resolves to an existing goal', () => {
  it('rejects a savings entry pointing at an unknown goal', () => {
    const state = emptyState()
    const m = month('2026-07')
    const entry: SavingsEntry = makeSavingsEntry({
      id: uuid('s1'),
      month: m,
      goalId: uuid('ghost'),
    })
    state.savingsEntries = { [m]: [entry] }

    expect(validate(state).ok).toBe(false)
  })
})

describe('invariant 10 — Goal.completedAt is present iff status is completed', () => {
  it('rejects a completed goal with no completedAt', () => {
    const state = emptyState()
    const goal: Goal = {
      id: uuid('g1'),
      name: 'Trip',
      icon: 'plane',
      color: PLACEHOLDER_COLOR,
      targetAmount: cents(100000),
      status: 'completed',
      createdAt: timestamp('2026-01-01T00:00:00.000Z'),
    }
    state.goals = [goal]

    expect(validate(state).ok).toBe(false)
  })

  it('rejects an active goal that carries a completedAt', () => {
    const state = emptyState()
    const goal: Goal = {
      id: uuid('g1'),
      name: 'Trip',
      icon: 'plane',
      color: PLACEHOLDER_COLOR,
      targetAmount: cents(100000),
      status: 'active',
      completedAt: timestamp('2026-01-01T00:00:00.000Z'),
      createdAt: timestamp('2026-01-01T00:00:00.000Z'),
    }
    state.goals = [goal]

    expect(validate(state).ok).toBe(false)
  })

  it('accepts a completed goal with completedAt set', () => {
    const state = emptyState()
    const goal: Goal = {
      id: uuid('g1'),
      name: 'Trip',
      icon: 'plane',
      color: PLACEHOLDER_COLOR,
      targetAmount: cents(100000),
      status: 'completed',
      completedAt: timestamp('2026-01-01T00:00:00.000Z'),
      createdAt: timestamp('2026-01-01T00:00:00.000Z'),
    }
    state.goals = [goal]

    expect(validate(state)).toEqual({ ok: true })
  })
})

describe('multiple violations', () => {
  it('reports every violation found, not just the first', () => {
    const state = emptyState()
    state.categories = [] // violates invariant 4, once per type
    state.creditCards = [card, { ...card, id: 'itau' as CardId, order: 5 }] // violates 5

    const result = validate(state)

    expect(result.ok).toBe(false)
    expect(!result.ok && result.violations.length).toBeGreaterThanOrEqual(2)
  })
})

describe('invariant 15 — a stored entry’s recurrenceId resolves to a rule that leaves its month free', () => {
  const rule = (overrides: Partial<Recurrence> = {}): Recurrence =>
    makeRecurrence({ id: uuid('r1'), kind: 'expense', startMonth: month('2026-03'), ...overrides })

  const withExpense = (recurrences: Recurrence[], expense: Expense) => {
    const state = emptyState()
    state.recurrences = recurrences
    state.expenses = { [expense.month]: [expense] }
    return validate(state)
  }

  it('accepts an entry with no recurrenceId', () => {
    expect(withExpense([rule()], makeExpense({ month: month('2026-04') }))).toEqual({ ok: true })
  })

  it('rejects a recurrenceId that resolves to no rule', () => {
    const result = withExpense(
      [],
      makeExpense({ month: month('2026-04'), recurrenceId: uuid('ghost') }),
    )
    expect(result.ok).toBe(false)
  })

  it('rejects an income linked to an expense rule', () => {
    const state = emptyState()
    state.recurrences = [rule({ endMonth: month('2026-03') })]
    const income = makeIncome({ month: month('2026-05'), recurrenceId: uuid('r1') })
    state.incomes = { [income.month]: [income] }
    expect(validate(state).ok).toBe(false)
  })

  it('rejects an entry in a month its rule already produces a row in — a double count', () => {
    const result = withExpense(
      [rule()],
      makeExpense({ month: month('2026-04'), recurrenceId: uuid('r1') }),
    )
    expect(result.ok).toBe(false)
  })

  it.each([
    ['outside the rule’s range', rule({ endMonth: month('2026-03') })],
    ['skipped by the rule', rule({ exceptions: { [month('2026-04')]: { skip: true } } })],
  ])('accepts a linked entry in a month %s', (_label, recurrence) => {
    const result = withExpense(
      [recurrence],
      makeExpense({ month: month('2026-04'), recurrenceId: uuid('r1') }),
    )
    expect(result).toEqual({ ok: true })
  })
})

describe('invariant 16 — income names no card', () => {
  const cardId = (id: string) => id as CardId

  it('rejects an income carrying a card', () => {
    const state = emptyState()
    const income = { ...makeIncome(), cardId: cardId('c1') } as Income
    state.incomes = { [income.month]: [income] }
    expect(validate(state).ok).toBe(false)
  })

  const template = { ...makeRecurrence().template, categoryId: SYSTEM_CATEGORY_IDS.income }

  it.each([
    ['template', { template: { ...template, cardId: cardId('c1') } }],
    [
      'override',
      { template, exceptions: { [month('2026-03')]: { override: { cardId: cardId('c1') } } } },
    ],
  ])('rejects an income rule naming a card in its %s', (_label, overrides) => {
    const state = emptyState()
    state.creditCards = [{ ...card, id: cardId('c1') }]
    state.recurrences = [
      makeRecurrence({ kind: 'income', startMonth: month('2026-01'), ...overrides }),
    ]
    const result = validate(state)
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(result.violations.map((v) => v.reason)).toEqual(['income rule names a card'])
  })
})
