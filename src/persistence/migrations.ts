import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { IsoDate, Timestamp } from '@/domain/date'
import type {
  CardId,
  Category,
  CategoryId,
  CategoryType,
  Expense,
  Income,
  Recurrence,
  RecurrenceException,
  SavingsEntry,
} from '@/domain/entities'
import { SYSTEM_CATEGORY_IDS } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import { lastMonthOfYear, type Month } from '@/domain/month'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { MigrationRegistry } from './migrate'

/**
 * One registry per persisted store, each keyed by the version it migrates from.
 *
 * They live together rather than inside their stores so the set is readable in
 * one place — the failure this file exists to prevent is two stores at the same
 * version running each other's migration, and that is invisible when each half
 * sits in a different file.
 *
 * The v1 -> v2 pair below is a pair for the same reason: the catalogue half
 * alone leaves every stored income and savings entry without the category v2
 * made required, and the ledger half alone points them at system categories
 * that do not exist yet. Either one on its own fails invariant 3 or 4 on the
 * very next load.
 */

/** The single system category v1 shipped, before there was one per type. */
const V1_SYSTEM_CATEGORY_ID = 'other' as CategoryId

// ---------------------------------------------------------------- catalogue

type CategoryV1 = Omit<Category, 'type'>

type CatalogV1 = { categories: CategoryV1[]; creditCards: CatalogData['creditCards'] }

/**
 * Every v1 category is an expense — the 11 defaults were all expenses, and the
 * form that created a custom one offered no choice. `other` becomes
 * `other-expense`, and the two system categories the other types now need are
 * seeded from `DEFAULT_CATEGORIES` rather than written out a second time.
 */
export function migrateCatalogV1ToV2(state: CatalogV1): CatalogData {
  const carried: Category[] = state.categories.map((category) =>
    category.id === V1_SYSTEM_CATEGORY_ID
      ? { ...category, id: SYSTEM_CATEGORY_IDS.expense, type: 'expense', isSystem: true }
      : { ...category, type: 'expense' },
  )

  const present = new Set(carried.map((c) => c.id))
  const missingSystem = DEFAULT_CATEGORIES.filter(
    (c) => c.isSystem && !present.has(c.id),
  ) as Category[]

  return {
    ...state,
    categories: [...carried, ...missingSystem].map((category, order) => ({ ...category, order })),
  }
}

// ------------------------------------------------------------------- ledger

type EntryV1 = { id: Uuid; month: Month; amount: Cents }

type IncomeV1 = EntryV1 & { description: string; recurrenceId?: Uuid }

type ExpenseV1 = EntryV1 & {
  description: string
  categoryId: CategoryId
  kind: 'fixed' | 'variable'
  date: IsoDate
  recurrenceId?: Uuid
}

type SavingsEntryV1 = EntryV1 & {
  date: IsoDate
  source?: string
  note?: string
  goalId?: Uuid
  confirmed: boolean
}

type RecurrenceTemplateV1 = {
  description: string
  amount: Cents
  categoryId?: CategoryId
  cardId?: CardId
}

type RecurrenceV1 = Omit<Recurrence, 'template' | 'exceptions'> & {
  template: RecurrenceTemplateV1
  exceptions: Record<Month, { skip: true } | { override: Partial<RecurrenceTemplateV1> }>
}

type LedgerV1 = {
  incomes: Record<Month, IncomeV1[]>
  expenses: Record<Month, ExpenseV1[]>
  savingsEntries: Record<Month, SavingsEntryV1[]>
  recurrences: RecurrenceV1[]
}

/** The first day of the month an entry was already filed under. */
function dayOf(month: Month): IsoDate {
  return `${month}-01` as IsoDate
}

function mapMonths<From, To>(
  byMonth: Record<Month, From[]>,
  map: (row: From, month: Month) => To,
): Record<Month, To[]> {
  return Object.fromEntries(
    Object.entries(byMonth).map(([month, rows]) => [
      month,
      rows.map((row) => map(row, month as Month)),
    ]),
  ) as Record<Month, To[]>
}

/**
 * The catalogue half renames v1 `other` to the expense system category, so every
 * reference to it in the ledger follows — or a v1 payload migrates into an id
 * that no longer resolves. It maps by the row's own type rather than straight
 * to `other-expense`: `other` was the one fallback for everything, and it is
 * the per-type fallback that inherits that role.
 */
function migrateCategoryId(id: CategoryId, type: CategoryType): CategoryId {
  return id === V1_SYSTEM_CATEGORY_ID ? SYSTEM_CATEGORY_IDS[type] : id
}

/** An override is a partial template: the same renames, and no category it did not name. */
function migrateException(
  exception: RecurrenceV1['exceptions'][Month],
  type: CategoryType,
): RecurrenceException {
  if ('skip' in exception) return exception
  const { description, categoryId, ...override } = exception.override
  return {
    override: {
      ...override,
      ...(description !== undefined && { name: description }),
      ...(categoryId !== undefined && { categoryId: migrateCategoryId(categoryId, type) }),
    },
  }
}

/**
 * `now` is injected rather than read here: `createdAt`/`updatedAt` are the one
 * kind of field that cannot be backfilled honestly, so the value a migrated row
 * gets is the migration's own clock and nothing better. Every v1 row predates
 * both fields, and no ledger CRUD ever shipped, so in practice this path runs
 * over an empty ledger — it exists so a hand-edited or hand-restored v1 payload
 * still loads instead of failing the shape.
 */
export function makeLedgerV1ToV2(now: () => number) {
  return function migrateLedgerV1ToV2(state: LedgerV1): LedgerData {
    const stamp = new Date(now()).toISOString() as Timestamp
    const stamps = { createdAt: stamp, updatedAt: stamp }

    // Each rename destructures the v1 field out rather than spreading over it:
    // a leftover `description` on a row whose text moved to `name` is the same
    // string twice, and `description` now means something else entirely.
    const incomes = mapMonths(state.incomes, ({ description, ...income }, month): Income => ({
      ...income,
      name: description,
      // v1 income had no day at all, only the month it was filed under.
      date: dayOf(month),
      // v1 income carried no category, and v2 requires one of the right type.
      categoryId: SYSTEM_CATEGORY_IDS.income,
      ...stamps,
    }))

    const expenses = mapMonths(state.expenses, ({ description, ...expense }): Expense => ({
      ...expense,
      name: description,
      categoryId: migrateCategoryId(expense.categoryId, 'expense'),
      ...stamps,
    }))

    const savingsEntries = mapMonths(
      state.savingsEntries,
      ({ source, note, ...entry }): SavingsEntry => ({
        ...entry,
        name: source ?? '',
        description: note,
        categoryId: SYSTEM_CATEGORY_IDS.savings,
        ...stamps,
      }),
    )

    const recurrences = state.recurrences.map((recurrence): Recurrence => {
      const { description, ...template } = recurrence.template
      return {
        ...recurrence,
        template: {
          ...template,
          name: description,
          // "Expenses only" in v1, so every income rule is missing it outright
          // and an expense rule may be too.
          categoryId: migrateCategoryId(
            template.categoryId ?? V1_SYSTEM_CATEGORY_ID,
            recurrence.kind,
          ),
        },
        exceptions: Object.fromEntries(
          Object.entries(recurrence.exceptions).map(([month, exception]) => [
            month,
            migrateException(exception, recurrence.kind),
          ]),
        ) as Record<Month, RecurrenceException>,
      }
    })

    return {
      incomes,
      expenses,
      savingsEntries,
      recurrences,
      // v1 had no horizon anywhere, so a migrated ledger starts where a fresh
      // install does rather than deriving nothing at all.
      horizon: lastMonthOfYear(new Date(now())),
    }
  }
}

// ---------------------------------------------------------------- registries

export const CATALOG_MIGRATIONS: MigrationRegistry = {
  1: migrateCatalogV1ToV2 as MigrationRegistry[number],
}

export const LEDGER_MIGRATIONS: MigrationRegistry = {
  1: makeLedgerV1ToV2(Date.now) as MigrationRegistry[number],
}

export const PLANNING_MIGRATIONS: MigrationRegistry = {}
