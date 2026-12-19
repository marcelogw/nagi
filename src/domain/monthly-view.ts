import type { Category, CategoryId, Recurrence, RecurrenceTemplate } from './entities'
import type { LedgerEntry, MonthRow } from './ledger'
import type { Cents } from './money'
import type { Month } from './month'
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

/** A row's name, amount and category — the entry's own, or the template in effect that month. */
export function rowFields<T extends LedgerEntry>(row: MonthRow<T>): RowFields {
  const source = row.source === 'entry' ? row.entry : row.occurrence.template
  return { name: source.name, amount: source.amount, categoryId: source.categoryId }
}

/** One collapsible group of a column: a category, its rows and their sum. */
export type CategoryGroup<T extends LedgerEntry> = {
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
export function groupByCategory<T extends LedgerEntry>(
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
      /** Whether the override changes the amount — the case the canvas words. */
      amountChanged: boolean
    }

/** Every exception of `rule`, oldest month first. */
export function differingMonths(rule: Recurrence): DifferingMonth[] {
  return Object.entries(rule.exceptions)
    .map(([key, exception]): DifferingMonth => {
      const month = key as Month
      if ('skip' in exception) return { month, kind: 'skip' }
      const template = effectiveTemplate(rule, month)
      return {
        month,
        kind: 'override',
        template,
        amountChanged: template.amount !== rule.template.amount,
      }
    })
    .toSorted((a, b) => a.month.localeCompare(b.month))
}
