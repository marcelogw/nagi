import type { CardBill, Expense, Income, Installment, Recurrence, SavingsEntry } from './entities'
import type { Uuid } from './ids'
import { lastInstallmentMonth } from './installments'
import type { LedgerEntry } from './ledger'
import { diffMonths, firstMonthOfYear, nextMonth, previousMonth, yearOf, type Month } from './month'
import { closeAt, producesRowIn, splitAt } from './recurrence'

/**
 * What the settings' danger zone deletes (`docs/decisions.md`, "Deleting a year
 * and deleting all entries"). Pure: categories, cards, goals and the horizon
 * are not here because neither deletion touches them.
 */

/** Everything that puts a row in a month. */
export type EntryRecords = {
  incomes: Record<Month, Income[]>
  expenses: Record<Month, Expense[]>
  savingsEntries: Record<Month, SavingsEntry[]>
  recurrences: Recurrence[]
  installments: Installment[]
  cardBills: Record<Month, CardBill[]>
}

export function noEntries(): EntryRecords {
  return {
    incomes: {},
    expenses: {},
    savingsEntries: {},
    recurrences: [],
    installments: [],
    cardBills: {},
  }
}

export function hasEntries(records: EntryRecords): boolean {
  return (
    storedMonths(records).length > 0 ||
    records.recurrences.length > 0 ||
    records.installments.length > 0
  )
}

/** The months with at least one stored entry of any kind, or a card's bill. */
function storedMonths({ incomes, expenses, savingsEntries, cardBills }: EntryRecords): Month[] {
  return [incomes, expenses, savingsEntries, cardBills].flatMap((byMonth) =>
    Object.entries(byMonth)
      .filter(([, entries]) => entries.length > 0)
      .map(([month]) => month as Month),
  )
}

const planYears = (plan: Installment) =>
  [
    yearOf(plan.startMonth),
    yearOf(lastInstallmentMonth(plan.startMonth, plan.totalInstallments)),
  ] as const

/** Whether every instalment of `plan` falls in `year`. */
function isWithin(plan: Installment, year: number): boolean {
  const [first, last] = planYears(plan)
  return first === year && last === year
}

/**
 * The plans with instalments both in `year` and in another one. A plan is
 * deleted as a whole or not at all, so these stay when the year is deleted.
 */
export function plansCrossing(installments: readonly Installment[], year: number): Installment[] {
  return installments.filter((plan) => {
    const [first, last] = planYears(plan)
    return first <= year && last >= year && first !== last
  })
}

/**
 * The years `deleteYear` would delete something from, the latest first. A rule
 * counts up to the horizon: past it, its months are not on any screen.
 */
export function deletableYears(records: EntryRecords, horizon: Month): number[] {
  const years = new Set(storedMonths(records).map(yearOf))
  for (const plan of records.installments) {
    const [first] = planYears(plan)
    if (isWithin(plan, first)) years.add(first)
  }
  for (const rule of records.recurrences) {
    const last =
      rule.endMonth !== null && diffMonths(rule.endMonth, horizon) > 0 ? rule.endMonth : horizon
    for (let month = rule.startMonth; diffMonths(month, last) >= 0; month = nextMonth(month)) {
      if (producesRowIn(rule, month)) years.add(yearOf(month))
    }
  }
  return [...years].toSorted((a, b) => b - a)
}

/**
 * What is left of `rule` outside `year`: nothing, the part before, the part
 * after, or both. The part after is a rule of its own when both are left, the
 * same as a "from this month on" edit makes.
 */
function ruleOutside(rule: Recurrence, year: number, newId: () => Uuid): Recurrence[] {
  const january = firstMonthOfYear(year)
  const nextJanuary = firstMonthOfYear(year + 1)

  const startsBefore = diffMonths(rule.startMonth, january) > 0
  const reachesYear = rule.endMonth === null || diffMonths(january, rule.endMonth) >= 0
  const startsAfter = diffMonths(nextJanuary, rule.startMonth) >= 0
  if (startsAfter || !reachesYear) return [rule]

  const endsAfter = rule.endMonth === null || diffMonths(nextJanuary, rule.endMonth) >= 0
  const before = startsBefore ? [closeAt(rule, previousMonth(january))] : []
  if (!endsAfter) return before
  const [, after] = splitAt(rule, nextJanuary, startsBefore ? newId() : rule.id)
  return [...before, after]
}

/** `byMonth` without the months of `year`. */
function outside<T>(byMonth: Record<Month, T[]>, year: number): Record<Month, T[]> {
  return Object.fromEntries(
    Object.entries(byMonth).filter(([month]) => yearOf(month as Month) !== year),
  )
}

/** The entries with no link to a rule that is not in `rules` any more. */
function withoutDeadLinks<T extends LedgerEntry>(
  byMonth: Record<Month, T[]>,
  rules: ReadonlySet<Uuid>,
): Record<Month, T[]> {
  const unlink = (entry: T): T => {
    if (entry.recurrenceId === undefined || rules.has(entry.recurrenceId)) return entry
    const { recurrenceId: _gone, ...rest } = entry
    return rest as T
  }
  return Object.fromEntries(
    Object.entries(byMonth).map(([month, entries]) => [month, entries.map(unlink)]),
  )
}

/**
 * `records` without anything in `year`, and every other year as it was. The one
 * thing that stays in the year is a plan that also reaches another one
 * (`plansCrossing`).
 */
export function deleteYear(records: EntryRecords, year: number, newId: () => Uuid): EntryRecords {
  const recurrences = records.recurrences.flatMap((rule) => ruleOutside(rule, year, newId))
  const rules = new Set(recurrences.map(({ id }) => id))
  return {
    incomes: withoutDeadLinks(outside(records.incomes, year), rules),
    expenses: withoutDeadLinks(outside(records.expenses, year), rules),
    savingsEntries: outside(records.savingsEntries, year),
    recurrences,
    installments: records.installments.filter((plan) => !isWithin(plan, year)),
    cardBills: outside(records.cardBills, year),
  }
}
