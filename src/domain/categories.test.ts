import { icons } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import {
  assertCanCreateCategory,
  assertCanRetypeCategory,
  assertMutableCategory,
  CategoryInUseError,
  CategoryNotFoundError,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_IDS,
  DuplicateCategoryIdError,
  groupCategoriesByType,
  InvalidCategoryIdError,
  normalizeCategoryId,
  ProtectedCategoryError,
  reassignEntriesCategory,
  reassignInstallmentsCategory,
  reassignRecurrencesCategory,
  reorderCategories,
  requireCategory,
} from './categories'
import type {
  Category,
  CategoryId,
  CategoryType,
  Expense,
  Income,
  Installment,
  Recurrence,
} from './entities'
import { SYSTEM_CATEGORY_IDS } from './entities'
import type { Cents } from './money'
import type { Month } from './month'
import type { Uuid } from './ids'

function makeCategory(
  id: string,
  order: number,
  isSystem = false,
  type: CategoryType = 'expense',
): Category {
  return { id: id as CategoryId, type, color: 'oklch(0.62 0.10 250)', icon: null, isSystem, order }
}

function makeRecurrence(
  id: string,
  templateCategoryId: string | undefined,
  exceptions: Recurrence['exceptions'] = {},
): Recurrence {
  return {
    id: id as Uuid,
    kind: 'expense',
    startMonth: '2026-01' as Month,
    endMonth: null,
    template: {
      name: 'x',
      day: 1,
      amount: 100 as Cents,
      categoryId: templateCategoryId as CategoryId,
    },
    exceptions,
  }
}

function makeExpense(id: string, categoryId: string, month: Month): Expense {
  return {
    id: id as never,
    month,
    name: 'x',
    amount: 100 as Cents,
    categoryId: categoryId as CategoryId,
    date: '2026-08-01' as never,
    createdAt: '2026-08-01T00:00:00.000Z' as never,
    updatedAt: '2026-08-01T00:00:00.000Z' as never,
  }
}

describe('normalizeCategoryId', () => {
  it('lowercases and hyphenates a plain name', () => {
    expect(normalizeCategoryId('Home Repairs')).toBe('home-repairs')
  })

  it('strips diacritics', () => {
    expect(normalizeCategoryId('Educação')).toBe('educacao')
  })

  it('collapses runs of non-alphanumeric characters into a single hyphen', () => {
    expect(normalizeCategoryId('Pets & Vet!!')).toBe('pets-vet')
  })

  it('trims leading and trailing hyphens', () => {
    expect(normalizeCategoryId('  --Groceries--  ')).toBe('groceries')
  })

  it('throws InvalidCategoryIdError when the name normalises to empty — P-12', () => {
    expect(() => normalizeCategoryId('🎉')).toThrow(InvalidCategoryIdError)
    try {
      normalizeCategoryId('🎉')
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidCategoryIdError)
      expect((error as InvalidCategoryIdError).sourceName).toBe('🎉')
    }
  })

  it('throws InvalidCategoryIdError for a blank name', () => {
    expect(() => normalizeCategoryId('   ')).toThrow(InvalidCategoryIdError)
  })
})

describe('DEFAULT_CATEGORIES / DEFAULT_CATEGORY_IDS', () => {
  it('has 21 entries — 18 defaults plus one system category per type — ordered contiguously from 0', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(21)
    expect(DEFAULT_CATEGORIES.map((c) => c.order)).toEqual([...Array(21).keys()])
  })

  it('opens non-empty for every type, not just expense', () => {
    const pickable = DEFAULT_CATEGORIES.filter((c) => !c.isSystem)
    expect(pickable.filter((c) => c.type === 'income')).toHaveLength(4)
    expect(pickable.filter((c) => c.type === 'expense')).toHaveLength(11)
    expect(pickable.filter((c) => c.type === 'savings')).toHaveLength(3)
  })

  it('carries exactly one system category per type, with that type id', () => {
    for (const [type, id] of Object.entries(SYSTEM_CATEGORY_IDS)) {
      const system = DEFAULT_CATEGORIES.filter((c) => c.isSystem && c.type === type)
      expect(system).toHaveLength(1)
      expect(system[0]?.id).toBe(id)
    }
  })

  it('reserves every seeded id, system categories included', () => {
    expect(DEFAULT_CATEGORY_IDS.size).toBe(21)
    for (const id of Object.values(SYSTEM_CATEGORY_IDS)) {
      expect(DEFAULT_CATEGORY_IDS.has(id)).toBe(true)
    }
    for (const category of DEFAULT_CATEGORIES) {
      expect(DEFAULT_CATEGORY_IDS.has(category.id)).toBe(true)
    }
  })

  // A renamed/removed lucide-react icon resolves to nothing and IconPicker
  // drops it silently — 'housing' shipped with 'home' after lucide-react 1.27
  // renamed it to 'house', so every default rendered with no icon at all.
  it('every icon resolves to a real lucide-react icon', () => {
    for (const category of DEFAULT_CATEGORIES.filter((c) => c.icon !== null)) {
      const pascalCase = category
        .icon!.split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join('')
      expect(icons, `"${category.icon}" (${category.id})`).toHaveProperty(pascalCase)
    }
  })
})

describe('reorderCategories', () => {
  it('reassigns order 0..n-1 to match the given id sequence', () => {
    const categories = [makeCategory('a', 0), makeCategory('b', 1), makeCategory('c', 2)]

    const result = reorderCategories(categories, ['c', 'a', 'b'] as CategoryId[])

    expect(result.map((c) => c.id)).toEqual(['c', 'a', 'b'])
    expect(result.map((c) => c.order)).toEqual([0, 1, 2])
  })

  it('leaves category identity/fields untouched besides order', () => {
    const categories = [makeCategory('a', 0), makeCategory('b', 1)]

    const result = reorderCategories(categories, ['b', 'a'] as CategoryId[])

    expect(result[0]).toMatchObject({ id: 'b', order: 0, icon: null })
    expect(result[1]).toMatchObject({ id: 'a', order: 1, icon: null })
  })

  it('throws when an id in the sequence does not match any given category', () => {
    const categories = [makeCategory('a', 0), makeCategory('b', 1)]
    expect(() => reorderCategories(categories, ['a', 'ghost'] as CategoryId[])).toThrow(
      /unknown category id "ghost"/,
    )
  })

  it('throws when orderedIds omits a category, silently dropping it', () => {
    const categories = [makeCategory('a', 0), makeCategory('b', 1)]
    expect(() => reorderCategories(categories, ['a'] as CategoryId[])).toThrow(
      /expected 2 ids, got 1/,
    )
  })
})

describe('reassignEntriesCategory', () => {
  it('reassigns every expense pointing at fromId to toId, across all months', () => {
    const expenses: Record<Month, Expense[]> = {
      ['2026-07' as Month]: [makeExpense('e1', 'lazer', '2026-07' as Month)],
      ['2026-08' as Month]: [
        makeExpense('e2', 'lazer', '2026-08' as Month),
        makeExpense('e3', 'health', '2026-08' as Month),
      ],
    }

    const result = reassignEntriesCategory(
      expenses,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result['2026-07' as Month]?.[0]?.categoryId).toBe(SYSTEM_CATEGORY_IDS.expense)
    expect(result['2026-08' as Month]?.[0]?.categoryId).toBe(SYSTEM_CATEGORY_IDS.expense)
    expect(result['2026-08' as Month]?.[1]?.categoryId).toBe('health')
  })

  it('is a no-op when no expense references fromId', () => {
    const expenses: Record<Month, Expense[]> = {
      ['2026-07' as Month]: [makeExpense('e1', 'health', '2026-07' as Month)],
    }

    const result = reassignEntriesCategory(
      expenses,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result).toEqual(expenses)
  })

  it('does not mutate the input', () => {
    const expenses: Record<Month, Expense[]> = {
      ['2026-07' as Month]: [makeExpense('e1', 'lazer', '2026-07' as Month)],
    }
    const snapshot = structuredClone(expenses)

    reassignEntriesCategory(expenses, 'lazer' as CategoryId, SYSTEM_CATEGORY_IDS.expense)

    expect(expenses).toEqual(snapshot)
  })

  // The generic is the point: income and savings entries carry a required
  // category too, and an expense-shaped helper only ever reached one of three.
  it('reassigns any entry that carries a categoryId, not only expenses', () => {
    const incomes: Record<Month, Income[]> = {
      ['2026-07' as Month]: [
        {
          id: 'i1' as never,
          month: '2026-07' as Month,
          date: '2026-07-01' as never,
          name: 'Bonus',
          amount: 100 as Cents,
          categoryId: 'freela' as CategoryId,
          createdAt: '2026-07-01T00:00:00.000Z' as never,
          updatedAt: '2026-07-01T00:00:00.000Z' as never,
        },
      ],
    }

    const result = reassignEntriesCategory(
      incomes,
      'freela' as CategoryId,
      SYSTEM_CATEGORY_IDS.income,
    )

    expect(result['2026-07' as Month]?.[0]?.categoryId).toBe(SYSTEM_CATEGORY_IDS.income)
  })
})

describe('reassignInstallmentsCategory', () => {
  const plan = (id: string, categoryId: string) =>
    ({ id, categoryId: categoryId as CategoryId }) as unknown as Installment

  it('moves only the plans on fromId, leaving the input untouched', () => {
    const installments = [plan('p1', 'groceries'), plan('p2', 'health')]

    const result = reassignInstallmentsCategory(
      installments,
      'groceries' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result.map((p) => p.categoryId)).toEqual([SYSTEM_CATEGORY_IDS.expense, 'health'])
    expect(result[1]).toBe(installments[1])
    expect(installments[0]?.categoryId).toBe('groceries')
  })
})

describe('reassignRecurrencesCategory', () => {
  it("reassigns a recurrence's template.categoryId when it matches fromId", () => {
    const recurrences = [makeRecurrence('r1', 'lazer')]

    const result = reassignRecurrencesCategory(
      recurrences,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result[0]?.template.categoryId).toBe(SYSTEM_CATEGORY_IDS.expense)
  })

  it("leaves a recurrence's template.categoryId untouched when it does not match fromId", () => {
    const recurrences = [makeRecurrence('r1', 'health')]

    const result = reassignRecurrencesCategory(
      recurrences,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result[0]?.template.categoryId).toBe('health')
  })

  it('reassigns an override.categoryId inside an exception when it matches fromId', () => {
    const recurrences = [
      makeRecurrence('r1', 'health', {
        ['2026-08' as Month]: { override: { categoryId: 'lazer' as CategoryId } },
      }),
    ]

    const result = reassignRecurrencesCategory(
      recurrences,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    const exception = result[0]?.exceptions['2026-08' as Month]
    expect(exception && 'override' in exception ? exception.override.categoryId : undefined).toBe(
      SYSTEM_CATEGORY_IDS.expense,
    )
  })

  it('leaves a skip exception untouched', () => {
    const recurrences = [makeRecurrence('r1', 'health', { ['2026-08' as Month]: { skip: true } })]

    const result = reassignRecurrencesCategory(
      recurrences,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    expect(result[0]?.exceptions['2026-08' as Month]).toEqual({ skip: true })
  })

  it("leaves an override's categoryId untouched when it does not match fromId", () => {
    const recurrences = [
      makeRecurrence('r1', 'health', {
        ['2026-08' as Month]: { override: { categoryId: 'health' as CategoryId } },
      }),
    ]

    const result = reassignRecurrencesCategory(
      recurrences,
      'lazer' as CategoryId,
      SYSTEM_CATEGORY_IDS.expense,
    )

    const exception = result[0]?.exceptions['2026-08' as Month]
    expect(exception && 'override' in exception ? exception.override.categoryId : undefined).toBe(
      'health',
    )
  })

  it('does not mutate the input', () => {
    const recurrences = [makeRecurrence('r1', 'lazer')]
    const snapshot = structuredClone(recurrences)

    reassignRecurrencesCategory(recurrences, 'lazer' as CategoryId, SYSTEM_CATEGORY_IDS.expense)

    expect(recurrences).toEqual(snapshot)
  })
})

describe('DuplicateCategoryIdError', () => {
  it('carries the colliding id', () => {
    const error = new DuplicateCategoryIdError('groceries' as CategoryId)
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('DuplicateCategoryIdError')
    expect(error.id).toBe('groceries')
  })
})

describe('assertCanCreateCategory', () => {
  it('throws DuplicateCategoryIdError when the id matches an existing category', () => {
    const existing = [makeCategory('groceries', 1)]
    expect(() => assertCanCreateCategory(existing, 'groceries' as CategoryId)).toThrow(
      DuplicateCategoryIdError,
    )
  })

  it('throws DuplicateCategoryIdError when the id matches a default not currently present', () => {
    expect(() => assertCanCreateCategory([], 'housing' as CategoryId)).toThrow(
      DuplicateCategoryIdError,
    )
  })

  it('does not throw for a genuinely free id', () => {
    expect(() => assertCanCreateCategory([], 'pets' as CategoryId)).not.toThrow()
  })
})

describe('assertMutableCategory', () => {
  it('throws ProtectedCategoryError carrying the category id for the system category', () => {
    expect(() => assertMutableCategory(makeCategory(SYSTEM_CATEGORY_IDS.expense, 0, true))).toThrow(
      ProtectedCategoryError,
    )
    try {
      assertMutableCategory(makeCategory(SYSTEM_CATEGORY_IDS.expense, 0, true))
    } catch (error) {
      expect(error).toBeInstanceOf(ProtectedCategoryError)
      expect((error as ProtectedCategoryError).id).toBe(SYSTEM_CATEGORY_IDS.expense)
    }
  })

  it('does not throw for a non-system category', () => {
    expect(() => assertMutableCategory(makeCategory('groceries', 1))).not.toThrow()
  })
})

describe('assertCanRetypeCategory', () => {
  const groceries = makeCategory('groceries', 1)
  const m = '2026-08' as Month
  const empty = {
    incomes: {},
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    installments: [],
  }

  it('allows a type change on a category nothing references', () => {
    expect(() => assertCanRetypeCategory(groceries, 'income', empty)).not.toThrow()
  })

  it('treats keeping the same type as no change at all', () => {
    const inUse = { ...empty, expenses: { [m]: [makeExpense('e1', 'groceries', m)] } }
    expect(() => assertCanRetypeCategory(groceries, 'expense', inUse)).not.toThrow()
  })

  // Every reference would be left on a category of the wrong type — invariant 3.
  it.each([
    ['an entry', { ...empty, expenses: { [m]: [makeExpense('e1', 'groceries', m)] } }],
    ['a recurrence template', { ...empty, recurrences: [makeRecurrence('r1', 'groceries')] }],
    [
      'an installment plan',
      { ...empty, installments: [{ categoryId: 'groceries' as CategoryId }] },
    ],
    [
      'an exception override',
      {
        ...empty,
        recurrences: [
          makeRecurrence('r1', SYSTEM_CATEGORY_IDS.expense, {
            [m]: { override: { categoryId: 'groceries' as CategoryId } },
          }),
        ],
      },
    ],
  ])('refuses while %s still points at it', (_, ledger) => {
    expect(() => assertCanRetypeCategory(groceries, 'income', ledger)).toThrow(CategoryInUseError)
  })

  // One system category per type (invariant 4) — retyping one leaves its type with none.
  it('refuses on a system category', () => {
    expect(() =>
      assertCanRetypeCategory(makeCategory(SYSTEM_CATEGORY_IDS.expense, 0, true), 'income', empty),
    ).toThrow(ProtectedCategoryError)
  })
})

describe('requireCategory', () => {
  it('returns the matching category', () => {
    const category = makeCategory('groceries', 1)
    expect(requireCategory([category], 'groceries' as CategoryId)).toBe(category)
  })

  it('throws CategoryNotFoundError carrying the missing id when no category matches', () => {
    expect(() => requireCategory([], 'ghost' as CategoryId)).toThrow(CategoryNotFoundError)
    try {
      requireCategory([], 'ghost' as CategoryId)
    } catch (error) {
      expect(error).toBeInstanceOf(CategoryNotFoundError)
      expect((error as CategoryNotFoundError).id).toBe('ghost')
    }
  })
})

describe('groupCategoriesByType', () => {
  it('groups by type in income → expense → savings order, whatever the input order', () => {
    const shuffled = DEFAULT_CATEGORIES.toReversed()

    expect(groupCategoriesByType(shuffled).map((group) => group.type)).toEqual([
      'income',
      'expense',
      'savings',
    ])
  })

  it("sorts each group by the user's order, not by insertion", () => {
    const groups = groupCategoriesByType(DEFAULT_CATEGORIES.toReversed())

    for (const group of groups) {
      const orders = group.categories.map((category) => category.order)
      expect(orders).toEqual(orders.toSorted((a, b) => a - b))
    }
  })

  it('puts every category in exactly one group, its own type', () => {
    const groups = groupCategoriesByType(DEFAULT_CATEGORIES)

    expect(groups.flatMap((group) => group.categories)).toHaveLength(DEFAULT_CATEGORIES.length)
    for (const group of groups) {
      expect(group.categories.every((category) => category.type === group.type)).toBe(true)
    }
  })

  it('scopes to one type when asked', () => {
    const groups = groupCategoriesByType(DEFAULT_CATEGORIES, 'savings')

    expect(groups.map((group) => group.type)).toEqual(['savings'])
  })

  it('drops a type with no categories rather than leaving an empty heading', () => {
    const incomeOnly = DEFAULT_CATEGORIES.filter((category) => category.type === 'income')

    expect(groupCategoriesByType(incomeOnly).map((group) => group.type)).toEqual(['income'])
    expect(groupCategoriesByType([])).toEqual([])
  })
})
