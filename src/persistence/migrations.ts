import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { IsoDate, Timestamp } from '@/domain/date'
import type {
  CardId,
  Category,
  CategoryId,
  CategoryType,
  Expense,
  Income,
  Installment,
  Recurrence,
  RecurrenceException,
  RecurrenceTemplate,
  SavingsEntry,
} from '@/domain/entities'
import { SYSTEM_CATEGORY_IDS } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import { lastMonthOfYear, type Month } from '@/domain/month'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { PlanningData } from '@/stores/planning-store'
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

// The v2 shapes, frozen here: v2 -> v3 reads them, and v1 -> v2 must keep
// producing them after the live entities move on.

type ExpenseV2 = Expense & { kind: 'fixed' | 'variable' }

type RecurrenceTemplateV2 = Omit<RecurrenceTemplate, 'day'>

type RecurrenceExceptionV2 = { skip: true } | { override: Partial<RecurrenceTemplateV2> }

type RecurrenceV2 = Omit<Recurrence, 'template' | 'exceptions'> & {
  template: RecurrenceTemplateV2
  exceptions: Record<Month, RecurrenceExceptionV2>
}

type LedgerV2 = Omit<LedgerV3, 'expenses' | 'recurrences'> & {
  expenses: Record<Month, ExpenseV2[]>
  recurrences: RecurrenceV2[]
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
): RecurrenceExceptionV2 {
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
  return function migrateLedgerV1ToV2(state: LedgerV1): LedgerV2 {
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

    const expenses = mapMonths(state.expenses, ({ description, ...expense }): ExpenseV2 => ({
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

    const recurrences = state.recurrences.map((recurrence): RecurrenceV2 => {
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
        ) as Record<Month, RecurrenceExceptionV2>,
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

/**
 * The day a v2 rule gets. No shipped screen ever created a rule, so a v2 rule
 * without a day can only come from an import or a hand-made payload; the first
 * of the month is the decision recorded for it (`docs/decisions.md`, "A
 * recurrence template carries its day of the month").
 */
const V2_RULE_DAY = 1

/**
 * v3 gives every recurrence template its day of the month, and drops
 * `Expense.kind`, which is now derived from `recurrenceId` (`docs/decisions.md`,
 * 2026-12-16). An override is left as it is: it names no day, so its month
 * follows the template's.
 */
export function migrateLedgerV2ToV3(state: LedgerV2): LedgerV3 {
  return {
    ...state,
    expenses: mapMonths(state.expenses, ({ kind: _kind, ...expense }): Expense => expense),
    recurrences: state.recurrences.map((recurrence): Recurrence => ({
      ...recurrence,
      template: { ...recurrence.template, day: V2_RULE_DAY },
      exceptions: recurrence.exceptions as Record<Month, RecurrenceException>,
    })),
  }
}

type LedgerV3 = Omit<LedgerData, 'cardBills'>

/**
 * v4 adds the bill totals typed per card and month. None is made out of the
 * expenses already on a card: nothing tells a whole bill entered as one from a
 * purchase, and with no total typed every month keeps the sum it had.
 */
export function migrateLedgerV3ToV4(state: LedgerV3): LedgerData {
  return { ...state, cardBills: {} }
}

// ----------------------------------------------------------------- planning

type PlanningV1 = Omit<PlanningData, 'installments'> & {
  installments: Omit<Installment, 'categoryId' | 'day'>[]
}

/**
 * The day a v1 installment plan gets — the first of the month, as a v2 rule
 * got (`docs/decisions.md`, "An installment plan carries a category and a
 * day").
 */
const V1_INSTALLMENT_DAY = 1

/**
 * v2 gives every installment plan an expense category and a day of the month.
 * No shipped screen created a plan, so a v1 one comes from an import or a
 * hand-made payload: it lands in the expense system category, on the 1st.
 */
export function migratePlanningV1ToV2(state: PlanningV1): PlanningData {
  return {
    ...state,
    installments: state.installments.map((installment): Installment => ({
      ...installment,
      categoryId: SYSTEM_CATEGORY_IDS.expense,
      day: V1_INSTALLMENT_DAY,
    })),
  }
}

// ---------------------------------------------------------------- registries

export const CATALOG_MIGRATIONS: MigrationRegistry = {
  1: migrateCatalogV1ToV2 as MigrationRegistry[number],
}

export const LEDGER_MIGRATIONS: MigrationRegistry = {
  1: makeLedgerV1ToV2(Date.now) as MigrationRegistry[number],
  2: migrateLedgerV2ToV3 as MigrationRegistry[number],
  3: migrateLedgerV3ToV4 as MigrationRegistry[number],
}

export const PLANNING_MIGRATIONS: MigrationRegistry = {
  1: migratePlanningV1ToV2 as MigrationRegistry[number],
}
