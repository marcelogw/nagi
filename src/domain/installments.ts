import { dateInMonth } from './date'
import type { Installment, InstallmentOccurrence } from './entities'
import { NotFoundError } from './errors'
import type { Cents } from './money'
import type { Uuid } from './ids'
import { diffMonths, offset, type Month } from './month'

/**
 * An installment plan as the ledger reads it: which month holds which
 * instalment, and what an edit of the whole plan touches
 * (`docs/decisions.md`, "An installment plan is edited as a whole"). Pure.
 */

/** A plan without its id — what the entry form saves as a new one. */
export type InstallmentDraft = Omit<Installment, 'id'>

/** The fields an edit of a plan may change. A note taken away is `description: undefined`. */
export type InstallmentChanges = Partial<Omit<InstallmentDraft, 'tagIds'>>

/** The month a plan's last instalment falls in. */
export function lastInstallmentMonth(startMonth: Month, totalInstallments: number): Month {
  return offset(startMonth, totalInstallments - 1)
}

/** What a plan costs in all: every instalment at its amount. */
export function installmentTotal(amountPerInstallment: Cents, totalInstallments: number): Cents {
  return (amountPerInstallment * totalInstallments) as Cents
}

/** `installment`'s occurrence in `month`, or `null` when the plan has none there. */
export function installmentOccurrence(
  installment: Installment,
  month: Month,
): InstallmentOccurrence | null {
  const index = diffMonths(installment.startMonth, month)
  if (index < 0 || index >= installment.totalInstallments) return null
  return { installment, number: index + 1, month, date: dateInMonth(month, installment.day) }
}

/**
 * The plan's first month once `occurrence` is moved to `month`: the whole
 * plan shifts by as many months as the occurrence did. Editing from 3/12 and
 * keeping its month leaves the start where it was.
 */
export function editedStartMonth(occurrence: InstallmentOccurrence, month: Month): Month {
  return offset(occurrence.installment.startMonth, diffMonths(occurrence.month, month))
}

/** Every plan's occurrence in `month`, in the plans' own order. */
export function installmentsIn(
  installments: readonly Installment[],
  month: Month,
): InstallmentOccurrence[] {
  return installments.flatMap((installment) => installmentOccurrence(installment, month) ?? [])
}

/**
 * The keys of a plan whose change moves money between months: the amount, the
 * count, the first month and the day. Name, category, card and note change no
 * month's total.
 */
const SCHEDULE_KEYS = ['amountPerInstallment', 'totalInstallments', 'startMonth', 'day'] as const

/**
 * Whether saving `changes` over `installment` rewrites a month already past —
 * the case the form warns about before saving. It does when the schedule
 * changes and the plan, before or after the edit, starts before `current`.
 */
export function rewritesPastMonths(
  installment: Installment,
  changes: InstallmentChanges,
  current: Month,
): boolean {
  const scheduleChanges = SCHEDULE_KEYS.some(
    (key) => changes[key] !== undefined && changes[key] !== installment[key],
  )
  if (!scheduleChanges) return false
  const start = changes.startMonth ?? installment.startMonth
  return diffMonths(installment.startMonth, current) > 0 || diffMonths(start, current) > 0
}

/**
 * `installment` with `changes` over it. A key the changes leave `undefined`
 * keeps the plan's value, except the note: a note the changes clear is left
 * out rather than stored as `undefined`, which does not survive a reload.
 */
export function applyInstallmentChanges(
  installment: Installment,
  changes: InstallmentChanges,
): Installment {
  const defined = Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as InstallmentChanges
  const { description, ...next } = { ...installment, ...defined }
  const cleared = 'description' in changes && changes.description === undefined
  return cleared || description === undefined ? next : { ...next, description }
}

/** Thrown when no installment plan has the id an action names. */
export class InstallmentNotFoundError extends NotFoundError {
  constructor(id: Uuid) {
    super(`Installment plan not found: ${id}`)
    this.name = 'InstallmentNotFoundError'
  }
}
