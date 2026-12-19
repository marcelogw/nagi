import { dateInMonth, dayOfMonth, type IsoDate, type Timestamp } from './date'
import {
  CLEARABLE_TEMPLATE_KEYS,
  type ClearableTemplateKey,
  type Expense,
  type Income,
  type Recurrence,
  type RecurrenceException,
  type RecurrenceOverride,
  type RecurrenceTemplate,
} from './entities'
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
export function undefinedOverrideKeys(override: RecurrenceOverride): string[] {
  return Object.entries(override)
    .filter(([, value]) => value === undefined)
    .map(([key]) => key)
}

/**
 * Thrown when an override sets a required template key — the name, day,
 * amount, category or tags — to `null`. Only an optional field can be cleared
 * for one month (`CLEARABLE_TEMPLATE_KEYS`); a required one is replaced.
 */
export class NullOverrideKeyError extends Error {
  readonly key: string

  constructor(key: string) {
    super(`Override clears a template key that cannot be cleared: ${key}`)
    this.name = 'NullOverrideKeyError'
    this.key = key
  }
}

function isClearable(key: string): key is ClearableTemplateKey {
  return (CLEARABLE_TEMPLATE_KEYS as readonly string[]).includes(key)
}

/** The keys of `override` set to `null` that cannot be cleared — none, in a valid one. */
export function unclearableNullKeys(override: RecurrenceOverride): string[] {
  return Object.entries(override)
    .filter(([key, value]) => value === null && !isClearable(key))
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

/**
 * Whether the rule produces a row in `month`, horizon aside: the month is in
 * its range and not skipped. What invariant 15 asks of a stored entry linked to
 * a rule — it may not sit in a month the rule already fills — and judged
 * without the horizon, so moving the horizon can never make valid state
 * invalid.
 */
export function producesRowIn(rule: Recurrence, month: Month): boolean {
  return covers(rule, month) && !isSkipped(rule, month)
}

/** The template in effect in `month`: the rule's own, with that month's override applied. */
export function effectiveTemplate(rule: Recurrence, month: Month): RecurrenceTemplate {
  const exception = rule.exceptions[month]
  if (exception === undefined || 'skip' in exception) return rule.template
  // Defined keys only: `setException` and invariant 13 refuse an undefined
  // one, and expansion still never lets it erase a field of the template.
  // `null` is the one way to take a field away, and only an optional one.
  const template: Record<string, unknown> = { ...rule.template }
  for (const [key, value] of Object.entries(exception.override)) {
    if (value === undefined) continue
    if (value === null) {
      if (isClearable(key)) delete template[key]
      continue
    }
    template[key] = value
  }
  return template as RecurrenceTemplate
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
  return producesRowIn(rule, month)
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
 * `undefined` is rejected (`UndefinedOverrideKeyError`), and so is `null` on a
 * key that cannot be cleared (`NullOverrideKeyError`).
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
    const [nullKey] = unclearableNullKeys(exception.override)
    if (nullKey !== undefined) throw new NullOverrideKeyError(nullKey)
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

/** The two entries a rule can be converted from or into. */
export type ConvertibleEntry =
  { kind: 'income'; entry: Income } | { kind: 'expense'; entry: Expense }

/**
 * Thrown when converting an entry that already belongs to a rule. Its month's
 * row is that rule's occurrence; the conversion to make is `toSingle` on the
 * rule, not a second rule over the same month.
 */
export class EntryAlreadyRecurringError extends Error {
  readonly entryId: Uuid

  constructor(entryId: Uuid) {
    super(`Entry already belongs to a recurrence: ${entryId}`)
    this.name = 'EntryAlreadyRecurringError'
    this.entryId = entryId
  }
}

/**
 * Single → recurring: a rule starting in the entry's month, ending at
 * `endMonth` (`null` — no end — by default in the form), on the entry's day.
 * The caller removes the entry, whose month is now the rule's first occurrence,
 * so the month still has one row (`docs/decisions.md`, "A single entry and a
 * rule convert into each other at the month being edited").
 *
 * An `endMonth` before the entry's month is rejected: the rule would end
 * before its first occurrence.
 */
export function toRecurring(
  source: ConvertibleEntry,
  endMonth: Month | null,
  nextId: Uuid,
): Recurrence {
  const { entry } = source
  if (entry.recurrenceId !== undefined) throw new EntryAlreadyRecurringError(entry.id)
  if (endMonth !== null && diffMonths(entry.month, endMonth) < 0) {
    throw new MonthOutsideRecurrenceError(endMonth)
  }
  const template: RecurrenceTemplate = {
    name: entry.name,
    day: dayOfMonth(entry.date),
    amount: entry.amount,
    categoryId: entry.categoryId,
    ...(entry.description !== undefined && { description: entry.description }),
    ...(source.kind === 'expense' &&
      source.entry.cardId !== undefined && { cardId: source.entry.cardId }),
    ...(entry.tagIds !== undefined && { tagIds: entry.tagIds }),
  }
  return {
    id: nextId,
    kind: source.kind,
    startMonth: entry.month,
    endMonth,
    template,
    exceptions: {},
  }
}

/** What `toSingle` leaves: the rule as it now stands, or `null` once deleted, and the entry. */
export type ToSingleResult = {
  recurrence: Recurrence | null
  entry: ConvertibleEntry
}

/**
 * Recurring → single at `month`: the rule is closed at M−1 and M becomes a
 * single entry holding the template in effect in M — override included — on
 * that month's date. When M is the rule's first month there is nothing before
 * it to keep, and the rule is deleted (`null`).
 *
 * M has to be a month the rule produces a row in: converting a month outside
 * its range or a skipped one would make an entry the user never saw. The
 * horizon is not consulted — M is a row on screen, so it is inside it.
 *
 * `entryId` and `now` are parameters, so this stays pure.
 */
export function toSingle(
  rule: Recurrence,
  month: Month,
  entryId: Uuid,
  now: Timestamp,
): ToSingleResult {
  if (!producesRowIn(rule, month)) throw new MonthOutsideRecurrenceError(month)
  const template = effectiveTemplate(rule, month)
  const common = {
    id: entryId,
    month,
    date: dateInMonth(month, template.day),
    name: template.name,
    amount: template.amount,
    categoryId: template.categoryId,
    createdAt: now,
    updatedAt: now,
    ...(template.description !== undefined && { description: template.description }),
    ...(template.tagIds !== undefined && { tagIds: template.tagIds }),
  }
  const entry: ConvertibleEntry =
    rule.kind === 'income'
      ? { kind: 'income', entry: common }
      : {
          kind: 'expense',
          entry: { ...common, ...(template.cardId !== undefined && { cardId: template.cardId }) },
        }
  const recurrence = month === rule.startMonth ? null : closeAt(rule, previousMonth(month))
  return { recurrence, entry }
}
