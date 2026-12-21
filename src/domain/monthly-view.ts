import type {
  CardId,
  Category,
  CategoryId,
  Expense,
  Recurrence,
  RecurrenceTemplate,
  SavingsEntry,
} from './entities'
import type { MonthRow, StoredEntry } from './ledger'
import type { Cents } from './money'
import { diffMonths, monthsOfYear, type Month } from './month'
import { effectiveTemplate } from './recurrence'

/**
 * The monthly view's derived state: a month's rows grouped the way the anchor
 * draws its columns, and the months a rule's info panel lists as different.
 * Pure, so the screen only renders what these return — nothing is grouped,
 * summed or sorted in JSX.
 */

/** What a row shows, whether a stored entry or a rule's occurrence carries it. */
export type RowFields = {
  name: string
  amount: Cents
  categoryId: CategoryId
}

/**
 * A row's name, amount and category — the entry's own, the template in effect
 * that month, or the installment plan's, at one instalment's amount.
 */
export function rowFields<T extends StoredEntry>(row: MonthRow<T>): RowFields {
  if (row.source === 'installment') {
    const { name, amountPerInstallment, categoryId } = row.occurrence.installment
    return { name, amount: amountPerInstallment, categoryId }
  }
  const source = row.source === 'entry' ? row.entry : row.occurrence.template
  return { name: source.name, amount: source.amount, categoryId: source.categoryId }
}

/** One collapsible group of a column: a category, its rows and their sum. */
export type CategoryGroup<T extends StoredEntry> = {
  categoryId: CategoryId
  rows: MonthRow<T>[]
  total: Cents
}

/**
 * A month's rows grouped by category, as the anchor groups each column
 * (`docs/decisions.md`, "A category belongs to one of income, expense or
 * savings").
 *
 * Groups follow the catalogue's own order — the order the user arranged on the
 * categories screen — and a category id the catalogue does not hold (which
 * invariant 3 forbids, but a row must not vanish over it) goes last, by id.
 * Inside a group the rows keep the order they came in: `monthRows` already
 * sorts by date. A category with no row in the month has no group.
 */
export function groupByCategory<T extends StoredEntry>(
  rows: readonly MonthRow<T>[],
  categories: readonly Category[],
): CategoryGroup<T>[] {
  const groups = new Map<CategoryId, CategoryGroup<T>>()
  for (const row of rows) {
    const { categoryId, amount } = rowFields(row)
    const group = groups.get(categoryId) ?? { categoryId, rows: [], total: 0 as Cents }
    groups.set(categoryId, {
      categoryId,
      rows: [...group.rows, row],
      total: (group.total + amount) as Cents,
    })
  }

  const order = new Map(categories.map((category) => [category.id, category.order]))
  return [...groups.values()].toSorted((a, b) => {
    const left = order.get(a.categoryId)
    const right = order.get(b.categoryId)
    if (left !== undefined && right !== undefined) return left - right
    if (left !== undefined) return -1
    if (right !== undefined) return 1
    return a.categoryId.localeCompare(b.categoryId)
  })
}

/** A savings row — always a stored entry. */
export type SavingsRow = Extract<MonthRow<SavingsEntry>, { source: 'entry' }>

/**
 * A month's savings entries as the Guardou column's rows, in date order — the
 * order `monthRows` gives the other two columns, and on the same date the
 * order they were stored in. Only stored entries: no rule produces savings
 * ("Recurring savings are out of v1") and no plan pays into one.
 */
export function savingsRows(entries: readonly SavingsEntry[] | undefined): SavingsRow[] {
  return (entries ?? [])
    .map((entry): SavingsRow => ({ source: 'entry', date: entry.date, entry }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}

/**
 * Where a savings entry's money was left, as its row and info panel name it —
 * the contribution's "Local", trimmed — or `undefined` when none was given.
 */
export function savingsLocation(entry: SavingsEntry): string | undefined {
  const place = entry.location?.trim()
  return place ? place : undefined
}

/** The card a row is on — the expense's own, the template's in effect that month, or the plan's. */
export function rowCardId(row: MonthRow<Expense>): CardId | undefined {
  if (row.source === 'installment') return row.occurrence.installment.cardId
  return row.source === 'entry' ? row.entry.cardId : row.occurrence.template.cardId
}

/**
 * The anchor's three Despesas groups (`docs/decisions.md`, "Despesas group as
 * Fixas, Variáveis and Cartão / Parcelas"), in the order it draws them.
 */
export const EXPENSE_GROUP_KINDS = ['fixed', 'variable', 'card'] as const

export type ExpenseGroupKind = (typeof EXPENSE_GROUP_KINDS)[number]

/** One group of the Despesas column: its kind, its rows and their sum. */
export type ExpenseGroup = {
  kind: ExpenseGroupKind
  rows: MonthRow<Expense>[]
  total: Cents
}

/**
 * Which Despesas group a row falls in, all derived: on a card — the card
 * bill's breakdown, a rule's month included — is Cartão / Parcelas; otherwise
 * a rule's occurrence is Fixas ("An expense is fixed when a rule produced it")
 * and a single entry Variáveis.
 */
export function expenseGroupKind(row: MonthRow<Expense>): ExpenseGroupKind {
  if (rowCardId(row) !== undefined) return 'card'
  return row.source === 'rule' ? 'fixed' : 'variable'
}

/**
 * A month's expense rows in the anchor's three groups, in its order. Inside a
 * group the rows keep the order they came in (`monthRows` sorts by date); a
 * group with no row in the month is left out.
 */
export function groupExpenses(rows: readonly MonthRow<Expense>[]): ExpenseGroup[] {
  return EXPENSE_GROUP_KINDS.map((kind) => {
    const inGroup = rows.filter((row) => expenseGroupKind(row) === kind)
    const total = inGroup.reduce((sum, row) => sum + rowFields(row).amount, 0) as Cents
    return { kind, rows: inGroup, total }
  }).filter((group) => group.rows.length > 0)
}

/**
 * A month that differs from its rule — what "Meses diferentes" lists, each
 * with "Restaurar" (`docs/decisions.md`, "A recurring entry is made and
 * changed from the entry form", Exceptions).
 */
export type DifferingMonth =
  | { month: Month; kind: 'skip' }
  | {
      month: Month
      kind: 'override'
      /** The template in effect that month. */
      template: RecurrenceTemplate
      /** What the override changes from the rule, in `TEMPLATE_FIELDS` order — the panel words each. */
      changed: TemplateField[]
    }

/**
 * Every field of a rule's template, in the order the info panel names them:
 * the amount first — it has its own line, "The rule says …" — then the rest
 * as the entry form lays them out.
 */
export const TEMPLATE_FIELDS = [
  'amount',
  'name',
  'day',
  'categoryId',
  'cardId',
  'description',
  'tagIds',
] as const satisfies readonly (keyof RecurrenceTemplate)[]

export type TemplateField = (typeof TEMPLATE_FIELDS)[number]

/** Tag lists compare as sets, and no list is the same as an empty one. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    const left = new Set(Array.isArray(a) ? a : [])
    const right = new Set(Array.isArray(b) ? b : [])
    return left.size === right.size && [...left].every((value) => right.has(value))
  }
  return a === b
}

/** The fields where `template` differs from `base`. An override restating the rule's value changes nothing. */
export function changedFields(
  base: RecurrenceTemplate,
  template: RecurrenceTemplate,
): TemplateField[] {
  return TEMPLATE_FIELDS.filter((field) => !sameValue(base[field], template[field]))
}

/** Every exception of `rule`, oldest month first. */
export function differingMonths(rule: Recurrence): DifferingMonth[] {
  return Object.entries(rule.exceptions)
    .map(([key, exception]): DifferingMonth => {
      const month = key as Month
      if ('skip' in exception) return { month, kind: 'skip' }
      const template = effectiveTemplate(rule, month)
      return { month, kind: 'override', template, changed: changedFields(rule.template, template) }
    })
    .toSorted((a, b) => a.month.localeCompare(b.month))
}

/**
 * The months the monthly view's selector offers from `month`: its own year,
 * January on, up to `horizon` — nothing past it is derived, so the route
 * refuses it. No year is shown or chosen there (`docs/decisions.md`, "The
 * monthly view's open gaps are built from existing components").
 */
export function selectableMonths(month: Month, horizon: Month): Month[] {
  return monthsOfYear(month).filter((candidate) => diffMonths(candidate, horizon) >= 0)
}

/** The return noted for a savings entry, trimmed, or `undefined` when none was. */
export function savingsYieldRate(entry: SavingsEntry): string | undefined {
  const rate = entry.yieldRate?.trim()
  return rate ? rate : undefined
}
