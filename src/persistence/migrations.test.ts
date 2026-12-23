import { describe, expect, it } from 'vitest'
import type { IsoDate } from '@/domain/date'
import { SYSTEM_CATEGORY_IDS, type CardId, type CategoryId } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import { validate, type DomainState } from '@/domain/invariants'
import type { Cents } from '@/domain/money'
import { lastMonthOfYear, type Month } from '@/domain/month'
import {
  CATALOG_MIGRATIONS,
  LEDGER_MIGRATIONS,
  makeLedgerV1ToV2,
  migrateCatalogV1ToV2,
  migrateLedgerV2ToV3,
  migrateLedgerV3ToV4,
  migratePlanningV1ToV2,
  PLANNING_MIGRATIONS,
} from './migrations'

// The two halves are one migration: the catalogue alone leaves every stored
// income and savings entry without the category v2 made required, and the
// ledger alone points them at system categories that do not exist yet. Both are
// exercised here, and then run together through `validate` — which is where the
// real regression shows up, on the next load rather than in either half.

const MIGRATED_AT = new Date(2026, 7, 16, 10, 0, 0).getTime()
const migrateLedger = makeLedgerV1ToV2(() => MIGRATED_AT)
/** v1 all the way to the current shape, as a v1 store's next load runs it. */
const migrateLedgerToCurrent = (state: Parameters<typeof migrateLedger>[0]) =>
  migrateLedgerV3ToV4(migrateLedgerV2ToV3(migrateLedger(state)))

/** A v1 catalogue: one system category with the old global id, every other one an expense. */
function catalogV1() {
  return {
    categories: [
      { id: 'other' as CategoryId, color: 'brand-ink', icon: null, isSystem: true, order: 0 },
      {
        id: 'groceries' as CategoryId,
        color: 'brand-ink',
        icon: 'shopping-cart',
        isSystem: false,
        order: 1,
      },
      {
        id: 'pets' as CategoryId,
        customLabel: 'Pets',
        color: 'brand-ink',
        icon: 'cat',
        isSystem: false,
        order: 2,
      },
    ],
    creditCards: [],
  }
}

/** A v1 ledger: no category on income or savings, no timestamps, no horizon. */
function ledgerV1() {
  return {
    incomes: {
      ['2026-08' as Month]: [
        {
          id: 'inc-1' as Uuid,
          month: '2026-08' as Month,
          description: 'Salary',
          amount: 300000 as Cents,
        },
      ],
    },
    expenses: {
      ['2026-08' as Month]: [
        {
          id: 'exp-1' as Uuid,
          month: '2026-08' as Month,
          description: 'Lunch',
          amount: 2500 as Cents,
          categoryId: 'groceries' as CategoryId,
          kind: 'variable' as const,
          date: '2026-08-05' as IsoDate,
        },
        {
          id: 'exp-2' as Uuid,
          month: '2026-08' as Month,
          description: 'Gift',
          amount: 4000 as Cents,
          categoryId: 'other' as CategoryId,
          kind: 'variable' as const,
          date: '2026-08-06' as IsoDate,
        },
      ],
    },
    savingsEntries: {
      ['2026-08' as Month]: [
        {
          id: 'sav-1' as Uuid,
          month: '2026-08' as Month,
          amount: 50000 as Cents,
          date: '2026-08-05' as IsoDate,
          source: 'Bonus',
          note: 'half of it',
          confirmed: true,
        },
      ],
    },
    recurrences: [
      {
        id: 'rec-income' as Uuid,
        kind: 'income' as const,
        startMonth: '2026-01' as Month,
        endMonth: null,
        template: { description: 'Salary', amount: 300000 as Cents },
        exceptions: {
          ['2026-12' as Month]: { override: { description: 'Salary + bonus' } },
        },
      },
      {
        id: 'rec-expense' as Uuid,
        kind: 'expense' as const,
        startMonth: '2026-01' as Month,
        endMonth: null,
        template: {
          description: 'Rent',
          amount: 180000 as Cents,
          categoryId: 'groceries' as CategoryId,
        },
        exceptions: {},
      },
      {
        id: 'rec-other' as Uuid,
        kind: 'expense' as const,
        startMonth: '2026-01' as Month,
        endMonth: null,
        template: {
          description: 'Gym',
          amount: 9000 as Cents,
          categoryId: 'other' as CategoryId,
        },
        exceptions: {
          ['2026-03' as Month]: { skip: true as const },
          ['2026-04' as Month]: {
            override: { description: 'Gym (annual fee)', categoryId: 'other' as CategoryId },
          },
          ['2026-05' as Month]: { override: { categoryId: 'groceries' as CategoryId } },
        },
      },
    ],
  }
}

describe('catalogue v1 -> v2', () => {
  it('maps the single `other` onto other-expense, keeping it protected', () => {
    const { categories } = migrateCatalogV1ToV2(catalogV1())

    expect(categories.find((c) => c.id === 'other')).toBeUndefined()
    expect(categories.find((c) => c.id === SYSTEM_CATEGORY_IDS.expense)).toMatchObject({
      type: 'expense',
      isSystem: true,
    })
  })

  it('seeds the two system categories v1 never had', () => {
    const { categories } = migrateCatalogV1ToV2(catalogV1())

    expect(
      categories
        .filter((c) => c.isSystem)
        .map((c) => c.id)
        .toSorted(),
    ).toEqual(Object.values(SYSTEM_CATEGORY_IDS).toSorted())
  })

  it('backfills type on every user-created category, and keeps order contiguous', () => {
    const { categories } = migrateCatalogV1ToV2(catalogV1())

    expect(categories.find((c) => c.id === 'pets')).toMatchObject({
      type: 'expense',
      customLabel: 'Pets',
    })
    // Every category v1 could hold was an expense; only the two seeded system
    // categories are of another type.
    expect(categories.filter((c) => c.type !== 'expense').map((c) => c.id)).toEqual([
      SYSTEM_CATEGORY_IDS.income,
      SYSTEM_CATEGORY_IDS.savings,
    ])
    expect(categories.map((c) => c.order)).toEqual([...categories.keys()])
  })
})

describe('ledger v1 -> v2', () => {
  it('injects other-income on every stored income, and gives it a day', () => {
    const { incomes } = migrateLedger(ledgerV1())

    expect(incomes['2026-08' as Month]?.[0]).toMatchObject({
      categoryId: SYSTEM_CATEGORY_IDS.income,
      name: 'Salary',
      date: '2026-08-01',
    })
  })

  it('injects other-savings, and moves source/note onto name/description', () => {
    const { savingsEntries } = migrateLedger(ledgerV1())

    expect(savingsEntries['2026-08' as Month]?.[0]).toMatchObject({
      categoryId: SYSTEM_CATEGORY_IDS.savings,
      name: 'Bonus',
      description: 'half of it',
    })
  })

  it('keeps an expense on its own category, and renames its description', () => {
    const { expenses } = migrateLedger(ledgerV1())

    expect(expenses['2026-08' as Month]?.[0]).toMatchObject({
      categoryId: 'groceries',
      name: 'Lunch',
    })
  })

  // A rename that spreads over the old field leaves the same text twice, under
  // a key that now means something else — `description` is optional detail now.
  it('leaves no v1 field behind on a renamed row', () => {
    const migrated = migrateLedger(ledgerV1())

    expect(migrated.expenses['2026-08' as Month]?.[0]).not.toHaveProperty('description', 'Lunch')
    expect(migrated.incomes['2026-08' as Month]?.[0]).not.toHaveProperty('description')
    expect(migrated.savingsEntries['2026-08' as Month]?.[0]).not.toHaveProperty('source')
    expect(migrated.savingsEntries['2026-08' as Month]?.[0]).not.toHaveProperty('note')
    expect(migrated.recurrences[0]?.template).not.toHaveProperty('description')
  })

  // `categoryId` on a template was "expenses only" in v1, so every income rule
  // is missing it outright — and a rule outlives every row it expanded into.
  it('gives an income recurrence template the category it never had', () => {
    const { recurrences } = migrateLedger(ledgerV1())

    expect(recurrences[0]?.template).toMatchObject({
      categoryId: SYSTEM_CATEGORY_IDS.income,
      name: 'Salary',
    })
    expect(recurrences[1]?.template.categoryId).toBe('groceries')
  })

  // The catalogue renames v1 `other`; every reference to it has to follow, or a
  // v1 payload migrates into an id that no longer resolves.
  it('follows the `other` rename into expenses, templates and exception overrides', () => {
    const { expenses, recurrences } = migrateLedger(ledgerV1())
    const rule = recurrences.find((r) => r.id === 'rec-other')

    expect(expenses['2026-08' as Month]?.[1]?.categoryId).toBe(SYSTEM_CATEGORY_IDS.expense)
    expect(rule?.template.categoryId).toBe(SYSTEM_CATEGORY_IDS.expense)
    expect(rule?.exceptions['2026-04' as Month]).toEqual({
      override: { name: 'Gym (annual fee)', categoryId: SYSTEM_CATEGORY_IDS.expense },
    })
  })

  it('leaves a skip alone, and an override on a live category untouched', () => {
    const rule = migrateLedger(ledgerV1()).recurrences.find((r) => r.id === 'rec-other')

    expect(rule?.exceptions['2026-03' as Month]).toEqual({ skip: true })
    expect(rule?.exceptions['2026-05' as Month]).toEqual({
      override: { categoryId: 'groceries' },
    })
  })

  // An override is a partial template, so it carried the same v1 field the
  // template did — and gains no category it did not name.
  it('renames description to name inside an override, adding nothing else', () => {
    const rule = migrateLedger(ledgerV1()).recurrences.find((r) => r.id === 'rec-income')

    expect(rule?.exceptions['2026-12' as Month]).toEqual({
      override: { name: 'Salary + bonus' },
    })
  })

  it('stamps the migration clock on rows that predate createdAt/updatedAt', () => {
    const { incomes } = migrateLedger(ledgerV1())
    const stamp = new Date(MIGRATED_AT).toISOString()

    expect(incomes['2026-08' as Month]?.[0]).toMatchObject({ createdAt: stamp, updatedAt: stamp })
  })

  it('gives a v1 ledger the horizon it never carried', () => {
    expect(migrateLedger(ledgerV1()).horizon).toBe(lastMonthOfYear(new Date(MIGRATED_AT)))
  })
})

describe('both halves together', () => {
  const planning = { installments: [], goals: [] }

  it('produces a state that passes every invariant', () => {
    const catalog = migrateCatalogV1ToV2(catalogV1())
    const ledger = migrateLedgerToCurrent(ledgerV1())

    expect(validate({ ...catalog, ...ledger, ...planning })).toEqual({ ok: true })
  })

  it('fails on the pre-v2 catalogue when only the ledger half runs', () => {
    const ledger = migrateLedgerToCurrent(ledgerV1())
    const stale = catalogV1() as unknown as Pick<DomainState, 'categories' | 'creditCards'>

    expect(validate({ ...stale, ...ledger, ...planning }).ok).toBe(false)
  })

  it('fails on the pre-v2 ledger when only the catalogue half runs', () => {
    const catalog = migrateCatalogV1ToV2(catalogV1())
    const stale = ledgerV1() as unknown as Pick<
      DomainState,
      'incomes' | 'expenses' | 'savingsEntries' | 'recurrences'
    >

    expect(
      validate({ ...catalog, ...stale, ...planning, cardBills: {}, horizon: '2026-12' as Month })
        .ok,
    ).toBe(false)
  })
})

describe('ledger v3 -> v4', () => {
  it('starts with no bill total and leaves everything else as it was', () => {
    const { cardBills: _none, ...v3 } = migrateLedgerToCurrent(ledgerV1())

    const v4 = migrateLedgerV3ToV4(v3)

    expect(v4).toEqual({ ...v3, cardBills: {} })
    expect(v4.expenses).toBe(v3.expenses)
  })
})

describe('ledger v2 -> v3', () => {
  const v2 = () => migrateLedger(ledgerV1())

  it('gives every rule a day, the first of the month', () => {
    const { recurrences } = migrateLedgerV2ToV3(v2())

    expect(recurrences.length).toBeGreaterThan(0)
    for (const rule of recurrences) expect(rule.template.day).toBe(1)
  })

  it('drops Expense.kind from every stored expense', () => {
    const before = v2()
    expect(Object.values(before.expenses).flat().length).toBeGreaterThan(0)

    for (const expense of Object.values(migrateLedgerV2ToV3(before).expenses).flat()) {
      expect(expense).not.toHaveProperty('kind')
    }
  })

  it('leaves every other field as it was', () => {
    const before = v2()
    const after = migrateLedgerV2ToV3(before)

    expect(after.incomes).toEqual(before.incomes)
    expect(after.savingsEntries).toEqual(before.savingsEntries)
    expect(after.horizon).toBe(before.horizon)
    expect(after.recurrences.map((r) => r.exceptions)).toEqual(
      before.recurrences.map((r) => r.exceptions),
    )
  })
})

describe('planning v1 -> v2', () => {
  const planV1 = {
    id: 'p1' as Uuid,
    name: 'Sofa',
    cardId: 'nubank' as CardId,
    totalInstallments: 10,
    amountPerInstallment: 5000 as Cents,
    startMonth: '2026-07' as Month,
  }

  it('gives every installment plan the expense system category and the 1st', () => {
    const { installments } = migratePlanningV1ToV2({ installments: [planV1], goals: [] })

    expect(installments).toEqual([{ ...planV1, categoryId: SYSTEM_CATEGORY_IDS.expense, day: 1 }])
  })

  it('leaves the goals alone', () => {
    const goals = [{ id: 'g1' }] as never
    expect(migratePlanningV1ToV2({ installments: [], goals }).goals).toBe(goals)
  })

  it('yields a plan the invariants accept', () => {
    const catalog = migrateCatalogV1ToV2(catalogV1())
    const card = {
      id: planV1.cardId,
      name: 'Nubank',
      color: 'oklch(0.62 0.10 250)',
      limit: null,
      order: 0,
    }
    const state: DomainState = {
      ...catalog,
      creditCards: [card],
      ...migrateLedgerToCurrent(ledgerV1()),
      ...migratePlanningV1ToV2({ installments: [planV1], goals: [] }),
    }

    expect(validate(state)).toEqual({ ok: true })
  })
})

// The registries are what the stores actually reach for; a migration exported
// but never registered is the same as no migration at all.
describe('registry wiring', () => {
  it('registers a v1 migration for both stores that reached v2', () => {
    expect(typeof CATALOG_MIGRATIONS[1]).toBe('function')
    expect(typeof LEDGER_MIGRATIONS[1]).toBe('function')
  })

  it('registers the planning v1 migration', () => {
    expect(PLANNING_MIGRATIONS[1]).toBe(migratePlanningV1ToV2)
  })

  it('registers the ledger v2 migration', () => {
    expect(LEDGER_MIGRATIONS[2]).toBe(migrateLedgerV2ToV3)
  })

  it('registers the ledger v3 migration', () => {
    expect(LEDGER_MIGRATIONS[3]).toBe(migrateLedgerV3ToV4)
  })

  it('runs the registered ledger migration against the live clock', () => {
    const migrated = (LEDGER_MIGRATIONS[1] as (s: unknown) => { horizon: Month })(ledgerV1())

    expect(migrated.horizon).toBe(lastMonthOfYear())
  })
})
