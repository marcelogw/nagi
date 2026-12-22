import type {
  Category,
  CategoryId,
  CategoryType,
  Installment,
  Recurrence,
  RecurrenceException,
} from './entities'
import { NotFoundError } from './errors'
import { CATEGORY_TYPES, SYSTEM_CATEGORY_IDS } from './entities'
import type { Month } from './month'

export class InvalidCategoryIdError extends Error {
  readonly sourceName: string

  constructor(sourceName: string) {
    super(`Category name normalises to an empty id: "${sourceName}"`)
    this.name = 'InvalidCategoryIdError'
    this.sourceName = sourceName
  }
}

export class DuplicateCategoryIdError extends Error {
  readonly id: CategoryId

  constructor(id: CategoryId) {
    super(`Category id already exists: "${id}"`)
    this.name = 'DuplicateCategoryIdError'
    this.id = id
  }
}

export class ProtectedCategoryError extends Error {
  readonly id: CategoryId

  constructor(id: CategoryId) {
    super(`The system category cannot be renamed or deleted: "${id}"`)
    this.name = 'ProtectedCategoryError'
    this.id = id
  }
}

export class CategoryInUseError extends Error {
  readonly id: CategoryId

  constructor(id: CategoryId) {
    super(`The category is in use, so its type cannot change: "${id}"`)
    this.name = 'CategoryInUseError'
    this.id = id
  }
}

export class CategoryNotFoundError extends NotFoundError {
  readonly id: CategoryId

  constructor(id: CategoryId) {
    super(`Category not found: "${id}"`)
    this.name = 'CategoryNotFoundError'
    this.id = id
  }
}

/** Returns `category`, or throws CategoryNotFoundError. */
export function requireCategory(categories: readonly Category[], id: CategoryId): Category {
  const category = categories.find((c) => c.id === id)
  if (!category) throw new CategoryNotFoundError(id)
  return category
}

const DIACRITICS_PATTERN = /[\u0300-\u036f]/g
const NON_ALPHANUMERIC_RUN_PATTERN = /[^a-z0-9]+/g
const EDGE_HYPHENS_PATTERN = /^-+|-+$/g

/**
 * Derives a CategoryId from a user-typed name. A name with no latin letters or
 * digits (e.g. an emoji) normalises to an empty id, which is rejected rather
 * than silently stored — P-12.
 */
export function normalizeCategoryId(name: string): CategoryId {
  const id = name
    .normalize('NFD')
    .replace(DIACRITICS_PATTERN, '')
    .toLowerCase()
    .replace(NON_ALPHANUMERIC_RUN_PATTERN, '-')
    .replace(EDGE_HYPHENS_PATTERN, '')

  if (id === '') {
    throw new InvalidCategoryIdError(name)
  }

  return id as CategoryId
}

const DEFAULT_CATEGORY_COLOR_CYCLE = [
  'oklch(0.64 0.10 168)',
  'oklch(0.62 0.10 250)',
  'oklch(0.62 0.11 285)',
  'oklch(0.64 0.10 210)',
  'oklch(0.64 0.11 25)',
  'oklch(0.63 0.10 95)',
  'oklch(0.62 0.11 300)',
  'oklch(0.63 0.11 350)',
]

/** The colour every system category carries — a neutral, outside the swatch cycle the pickable defaults use. */
const SYSTEM_CATEGORY_COLOR = 'brand-ink'

type CategorySeed = readonly [id: string, type: CategoryType, icon: string | null]

/**
 * The catalogue every fresh install ships with: 18 defaults plus the three
 * protected system categories (`SYSTEM_CATEGORY_IDS`), one per type.
 *
 * Grouped by type, in the monthly view's own column order (income, expense,
 * savings), with each type's system category last inside its group — a typed
 * list has to open non-empty for all three, and before this every default was
 * an expense.
 *
 * No `name`/label field: a default's display name is never stored, it is
 * always resolved at render time by translating the id — see the dual-label
 * rule on `Category.customLabel`. Ids are the canonical English term per the
 * glossary, and the income and savings ids name the same concepts the design
 * dataset does (Salário · Renda extra · Rendimentos · Reembolsos, Reserva ·
 * Investimentos · Objetivos). `objectives` rather than `goals`: a `Goal` is a
 * different concept in this domain, and one name means one thing.
 */
const CATEGORY_SEEDS: readonly CategorySeed[] = [
  ['salary', 'income', 'briefcase'],
  ['extra-income', 'income', 'sparkle'],
  ['investment-income', 'income', 'trending-up'],
  ['reimbursements', 'income', 'undo-2'],
  [SYSTEM_CATEGORY_IDS.income, 'income', null],

  ['housing', 'expense', 'house'],
  ['utilities', 'expense', 'plug-zap'],
  ['education', 'expense', 'graduation-cap'],
  ['subscriptions', 'expense', 'credit-card'],
  ['groceries', 'expense', 'shopping-cart'],
  ['food', 'expense', 'utensils'],
  ['transport', 'expense', 'car'],
  ['health', 'expense', 'heart-pulse'],
  ['leisure', 'expense', 'film'],
  ['electronics', 'expense', 'wifi'],
  ['courses', 'expense', 'book-open'],
  [SYSTEM_CATEGORY_IDS.expense, 'expense', null],

  ['reserve', 'savings', 'shield'],
  ['investments', 'savings', 'landmark'],
  ['objectives', 'savings', 'piggy-bank'],
  [SYSTEM_CATEGORY_IDS.savings, 'savings', null],
]

/**
 * Every seeded category, in `order` 0..n-1 — invariant 5 wants the collection
 * contiguous, and the system categories sit inside that one sequence rather
 * than beside it, so the store seeds one list instead of splicing two.
 */
export const DEFAULT_CATEGORIES: readonly Category[] = CATEGORY_SEEDS.map(
  ([id, type, icon], index) => ({
    id: id as CategoryId,
    type,
    color: isSystemCategoryId(id)
      ? SYSTEM_CATEGORY_COLOR
      : (DEFAULT_CATEGORY_COLOR_CYCLE[index % DEFAULT_CATEGORY_COLOR_CYCLE.length] as string),
    icon,
    isSystem: isSystemCategoryId(id),
    order: index,
  }),
)

function isSystemCategoryId(id: string): boolean {
  return Object.values(SYSTEM_CATEGORY_IDS).includes(id as CategoryId)
}

/** Every reserved category id — the 18 defaults plus the three system categories — never assignable to a new custom category, even if the default was since deleted. */
export const DEFAULT_CATEGORY_IDS: ReadonlySet<CategoryId> = new Set(
  DEFAULT_CATEGORIES.map((c) => c.id),
)

/** Throws DuplicateCategoryIdError if `id` is already in use or reserved by a default. */
export function assertCanCreateCategory(existing: readonly Category[], id: CategoryId): void {
  if (DEFAULT_CATEGORY_IDS.has(id) || existing.some((c) => c.id === id)) {
    throw new DuplicateCategoryIdError(id)
  }
}

/** Throws ProtectedCategoryError if `category` is the system category. */
export function assertMutableCategory(category: Category): void {
  if (category.isSystem) {
    throw new ProtectedCategoryError(category.id)
  }
}

/** Everything that can point at a category: the ledger, and the installment plans. */
export type CategoryReferences = {
  incomes: Readonly<Record<Month, readonly { categoryId: CategoryId }[]>>
  expenses: Readonly<Record<Month, readonly { categoryId: CategoryId }[]>>
  savingsEntries: Readonly<Record<Month, readonly { categoryId: CategoryId }[]>>
  recurrences: readonly Recurrence[]
  installments: readonly { categoryId: CategoryId }[]
}

function isCategoryInUse(id: CategoryId, ledger: CategoryReferences): boolean {
  const entries = [ledger.incomes, ledger.expenses, ledger.savingsEntries].flatMap((byMonth) =>
    Object.values(byMonth).flat(),
  )
  return (
    entries.some((entry) => entry.categoryId === id) ||
    ledger.installments.some((installment) => installment.categoryId === id) ||
    ledger.recurrences.some(
      (recurrence) =>
        recurrence.template.categoryId === id ||
        Object.values(recurrence.exceptions).some(
          (exception) => !('skip' in exception) && exception.override.categoryId === id,
        ),
    )
  )
}

/**
 * Throws unless `category` can become `type`. A system category never can — its
 * type would be left with none (invariant 4) — and a category anything still
 * points at cannot either, because every one of those references would sit on
 * a category of the wrong type (invariant 3). Unused, it is a free choice.
 */
export function assertCanRetypeCategory(
  category: Category,
  type: CategoryType,
  ledger: CategoryReferences,
): void {
  if (category.type === type) return
  assertMutableCategory(category)
  if (isCategoryInUse(category.id, ledger)) throw new CategoryInUseError(category.id)
}

/** Reassigns order 0..n-1 to match `orderedIds`' sequence — Invariant 5. */
export function reorderCategories(
  categories: readonly Category[],
  orderedIds: readonly CategoryId[],
): Category[] {
  if (orderedIds.length !== categories.length) {
    throw new Error(
      `reorderCategories: expected ${categories.length} ids, got ${orderedIds.length}`,
    )
  }

  const byId = new Map(categories.map((c) => [c.id, c]))
  return orderedIds.map((id, index) => {
    const category = byId.get(id)
    if (!category) throw new Error(`reorderCategories: unknown category id "${id}"`)
    return { ...category, order: index }
  })
}

/**
 * Reassigns every entry pointing at `fromId` to `toId`, across all months —
 * used when a category is deleted.
 *
 * Generic over the entry, not expense-shaped: income and savings entries each
 * carry a required category too, and a per-collection copy of this loop is how
 * one of the three gets forgotten and left on an id that no longer resolves.
 */
export function reassignEntriesCategory<T extends { categoryId: CategoryId }>(
  entries: Readonly<Record<Month, T[]>>,
  fromId: CategoryId,
  toId: CategoryId,
): Record<Month, T[]> {
  const result: Record<Month, T[]> = {}
  for (const [month, rows] of Object.entries(entries)) {
    result[month as Month] = rows.map((row) =>
      row.categoryId === fromId ? { ...row, categoryId: toId } : row,
    )
  }
  return result
}

/**
 * Reassigns `fromId` to `toId` inside every recurrence that references it — its
 * template, and any exception override — used alongside `reassignExpensesCategory`
 * when a category is deleted. A recurrence's `template.categoryId` and an
 * exception's `override.categoryId` outlive any already-materialised Expense
 * rows, so missing this leaves a dangling category id that resurfaces (Invariant
 * 3 violation) the next time the recurrence expands into a future month.
 */
export function reassignRecurrencesCategory(
  recurrences: readonly Recurrence[],
  fromId: CategoryId,
  toId: CategoryId,
): Recurrence[] {
  return recurrences.map((recurrence) => {
    const template =
      recurrence.template.categoryId === fromId
        ? { ...recurrence.template, categoryId: toId }
        : recurrence.template

    const exceptions = Object.fromEntries(
      Object.entries(recurrence.exceptions).map(([month, exception]) => {
        const reassigned = reassignExceptionCategory(exception, fromId, toId)
        return [month, reassigned]
      }),
    ) as Record<Month, RecurrenceException>

    return { ...recurrence, template, exceptions }
  })
}

/**
 * Reassigns every installment plan on `fromId` to `toId` — used when a
 * category is deleted, alongside the ledger's own reassignment.
 */
export function reassignInstallmentsCategory(
  installments: readonly Installment[],
  fromId: CategoryId,
  toId: CategoryId,
): Installment[] {
  return installments.map((installment) =>
    installment.categoryId === fromId ? { ...installment, categoryId: toId } : installment,
  )
}

function reassignExceptionCategory(
  exception: RecurrenceException,
  fromId: CategoryId,
  toId: CategoryId,
): RecurrenceException {
  if ('skip' in exception) return exception
  if (exception.override.categoryId !== fromId) return exception
  return { override: { ...exception.override, categoryId: toId } }
}

/** One category type and its categories, in the user's own order. */
export type CategoryGroup = {
  type: CategoryType
  categories: Category[]
}

/**
 * The categories grouped by type, in `CATEGORY_TYPES` order, each group sorted
 * by the user's `order` — what a category picker lists.
 *
 * `only` scopes the result to one type, for a picker opened from one column.
 * An empty group is dropped rather than drawn as a heading over nothing.
 */
export function groupCategoriesByType(
  categories: readonly Category[],
  only?: CategoryType,
): CategoryGroup[] {
  return CATEGORY_TYPES.filter((type) => only === undefined || type === only)
    .map((type) => ({
      type,
      categories: categories
        .filter((category) => category.type === type)
        .toSorted((a, b) => a.order - b.order),
    }))
    .filter((group) => group.categories.length > 0)
}
