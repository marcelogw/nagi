import { dateInMonth, type IsoDate } from './date'
import type { Recurrence, RecurrenceException, RecurrenceTemplate } from './entities'
import type { Uuid } from './ids'
import { diffMonths, previousMonth, type Month } from './month'

/**
 * Recurrence as behaviour: expanding a rule into a month, and the pointwise
 * exceptions that one month can carry.
 *
 * One implementation for income and expense. The predecessor wrote these rules
 * twice — once per kind — and the two drifted; `kind` is carried on the rule
 * and never branched on here, because nothing about expanding a rule, closing
 * it or splitting it differs between the two.
 *
 * Every function is pure. Occurrences are derived on read and never written
 * ahead (`P-04`), so expansion produces no entity with an id or a timestamp in
 * it — those belong to the store, and inventing them is how a derived row
 * starts looking stored. Ids a conversion needs come in as parameters.
 */

/** Thrown when a month lies outside the rule, or is one it produces no row in. */
export class MonthOutsideRecurrenceError extends Error {
  readonly month: Month

  constructor(month: Month) {
    super(`Month is outside the recurrence: ${month}`)
    this.name = 'MonthOutsideRecurrenceError'
    this.month = month
  }
}

/**
 * Thrown when an override names a template key with the value `undefined`.
 *
 * Spread over the template, such a key erases the field — a required `amount`
 * or `categoryId` included — and `undefined` does not survive a JSON round
 * trip, so the month would expand one way in memory and another after a
 * reload. Leaving the key out is how an override says "as the template".
 */
export class UndefinedOverrideKeyError extends Error {
  readonly key: string

  constructor(key: string) {
    super(`Override sets a template key to undefined: ${key}`)
    this.name = 'UndefinedOverrideKeyError'
    this.key = key
  }
}

/** The keys of `override` whose value is `undefined` — none, in a valid one. */
export function undefinedOverrideKeys(override: Partial<RecurrenceTemplate>): string[] {
  return Object.entries(override)
    .filter(([, value]) => value === undefined)
    .map(([key]) => key)
}

/**
 * One month's row derived from a rule — the same shape `InstallmentOccurrence`
 * has for a plan, and derived for the same reason.
 *
 * It carries the rule and a template rather than an `Income` or an `Expense`,
 * because an occurrence has no id and no timestamps of its own: there is no
 * honest entry to hand back. The caller renders the template and links the row
 * to `recurrence.id`.
 */
export type RecurrenceOccurrence = {
  recurrence: Recurrence
  month: Month
  /** The template's day in this month, clamped to its last day. */
  date: IsoDate
  /** The rule's template with this month's override applied, when it has one. */
  template: RecurrenceTemplate
}

/**
 * Whether `month` falls inside the rule's stored `[startMonth, endMonth]`,
 * ignoring both exceptions and the horizon.
 *
 * This is the range an `exceptions` key has to sit inside, and that is the
 * whole boundary between the two ways of changing a rule: an exception is
 * pointwise and says nothing about the next month, `splitAt` is the long-term
 * mutation, and no state is representable both ways as long as a key outside
 * the range is rejected (`docs/decisions.md`, "Phase 3 ships recurrence as
 * domain only").
 */
export function covers(rule: Recurrence, month: Month): boolean {
  if (diffMonths(rule.startMonth, month) < 0) return false
  return rule.endMonth === null || diffMonths(month, rule.endMonth) >= 0
}

function isSkipped(rule: Recurrence, month: Month): boolean {
  const exception = rule.exceptions[month]
  return exception !== undefined && 'skip' in exception
}

function effectiveTemplate(rule: Recurrence, month: Month): RecurrenceTemplate {
  const exception = rule.exceptions[month]
  if (exception === undefined || 'skip' in exception) return rule.template
  // Defined keys only: `setException` and invariant 13 refuse an undefined
  // one, and expansion still never lets it erase a field of the template.
  const defined = Object.fromEntries(
    Object.entries(exception.override).filter(([, value]) => value !== undefined),
  ) as Partial<RecurrenceTemplate>
  return { ...rule.template, ...defined }
}

/**
 * Whether the rule produces a row in `month`.
 *
 * The horizon is a hard stop and applies to closed rules too: months beyond it
 * are never derived and not navigable ("The future is bounded by a stored
 * horizon, not materialised"). An installment plan is the one thing summed past
 * it, because its schedule is fully determined at creation; a rule's is not.
 */
export function occursIn(rule: Recurrence, month: Month, horizon: Month): boolean {
  if (diffMonths(month, horizon) < 0) return false
  return covers(rule, month) && !isSkipped(rule, month)
}

/** The rule's occurrence in `month`, or `null` when it has none. */
export function expand(
  rule: Recurrence,
  month: Month,
  horizon: Month,
): RecurrenceOccurrence | null {
  if (!occursIn(rule, month, horizon)) return null
  const template = effectiveTemplate(rule, month)
  return { recurrence: rule, month, date: dateInMonth(month, template.day), template }
}

/** Every rule's occurrence in `month`, in the order the rules were given. */
export function expandMonth(
  rules: readonly Recurrence[],
  month: Month,
  horizon: Month,
): RecurrenceOccurrence[] {
  return rules.flatMap((rule) => expand(rule, month, horizon) ?? [])
}

/**
 * Records a single-month deviation — an override, or a skip.
 *
 * A key outside `[startMonth, endMonth]` is rejected rather than stored: an
 * exception in a month the rule does not cover would say what `startMonth` and
 * `endMonth` already say, and one state with two representations is exactly
 * what this boundary exists to prevent.
 *
 * For the same reason an empty override is not stored: it says what having no
 * exception says, so it clears the month instead. An override key set to
 * `undefined` is rejected (`UndefinedOverrideKeyError`).
 */
export function setException(
  rule: Recurrence,
  month: Month,
  exception: RecurrenceException,
): Recurrence {
  if (!covers(rule, month)) throw new MonthOutsideRecurrenceError(month)
  if ('override' in exception) {
    const [undefinedKey] = undefinedOverrideKeys(exception.override)
    if (undefinedKey !== undefined) throw new UndefinedOverrideKeyError(undefinedKey)
    if (Object.keys(exception.override).length === 0) {
      return { ...rule, exceptions: pickExceptions(rule, (key) => key !== month) }
    }
  }
  return { ...rule, exceptions: { ...rule.exceptions, [month]: exception } }
}

/** The exceptions of `rule` whose month `keep` accepts. */
function pickExceptions(
  rule: Recurrence,
  keep: (month: Month) => boolean,
): Recurrence['exceptions'] {
  return Object.fromEntries(
    Object.entries(rule.exceptions).filter(([month]) => keep(month as Month)),
  ) as Recurrence['exceptions']
}

/**
 * Ends the rule with `month` as the last month it covers.
 *
 * Closing never extends, so a month outside the range is rejected. Exceptions
 * past the new end are dropped: kept, they would sit outside the range — the
 * one state the boundary with `splitAt` forbids.
 */
export function closeAt(rule: Recurrence, month: Month): Recurrence {
  if (!covers(rule, month)) throw new MonthOutsideRecurrenceError(month)
  return {
    ...rule,
    endMonth: month,
    exceptions: pickExceptions(rule, (key) => diffMonths(key, month) >= 0),
  }
}

/**
 * "This and future": closes the rule at M−1 and opens a new one at M, with the
 * same kind, template and end. The caller edits the new rule's template.
 *
 * History is never rewritten — every month keeps its row, and each exception
 * moves to whichever rule now covers its month. Splitting at `startMonth` is
 * rejected: it would close the old rule before it began, and changing a rule
 * from its first month on is an edit, not a split.
 *
 * `nextId` is a parameter, so this stays pure; the caller takes it from
 * `newId()`.
 */
export function splitAt(rule: Recurrence, month: Month, nextId: Uuid): [Recurrence, Recurrence] {
  if (!covers(rule, month) || month === rule.startMonth) {
    throw new MonthOutsideRecurrenceError(month)
  }
  const before = closeAt(rule, previousMonth(month))
  const after: Recurrence = {
    ...rule,
    id: nextId,
    startMonth: month,
    exceptions: pickExceptions(rule, (key) => diffMonths(month, key) >= 0),
  }
  return [before, after]
}
