import { monthOfDate, type IsoDate, type Timestamp } from './date'
import {
  MAX_DAY_OF_MONTH,
  MIN_DAY_OF_MONTH,
  SYSTEM_CATEGORY_IDS,
  type CardBill,
  type CategoryId,
  type Expense,
  type Income,
  type Installment,
  type InstallmentOccurrence,
  type Recurrence,
  type RecurrenceTemplate,
  type SavingsEntry,
} from './entities'
import { NotFoundError } from './errors'
import type { Uuid } from './ids'
import { installmentsIn } from './installments'
import type { Cents } from './money'
import { diffMonths, nextMonth, previousMonth, type Month } from './month'
import {
  closeAt,
  covers,
  expandMonth,
  MonthOutsideRecurrenceError,
  producesRowIn,
  splitAt,
  type RecurrenceOccurrence,
} from './recurrence'

/**
 * Income and expense as the ledger store changes them: single entries kept in
 * month buckets, and the rule actions the entry form's recurrence controls call
 * (`docs/decisions.md`, "A recurring entry is made and changed from the entry
 * form").
 *
 * Every function is pure and returns new values; ids and timestamps come in as
 * parameters. A rule's rows are never stored — a month's read is its stored
 * entries plus `expandMonth` (`docs/decisions.md`, "A rule's rows are derived,
 * never stored"), so nothing here writes a `recurrenceId`.
 */

/** The two entries the ledger stores per month and a rule can expand into. */
export type LedgerEntry = Income | Expense

/**
 * Every entry the ledger keeps in month buckets — the two a rule can expand
 * into, and the savings entry, which no rule produces ("Recurring savings are
 * out of v1") but which is bucketed, created and edited the same way.
 */
export type StoredEntry = LedgerEntry | SavingsEntry

export type EntriesByMonth<T extends StoredEntry> = Record<Month, T[]>

/** Thrown when an entry id is not in the month it was looked up in. */
export class EntryNotFoundError extends NotFoundError {
  readonly id: Uuid

  constructor(id: Uuid) {
    super(`Entry not found: ${id}`)
    this.name = 'EntryNotFoundError'
    this.id = id
  }
}

/** Thrown when a rule id resolves to no recurrence. */
export class RecurrenceNotFoundError extends NotFoundError {
  readonly id: Uuid

  constructor(id: Uuid) {
    super(`Recurrence not found: ${id}`)
    this.name = 'RecurrenceNotFoundError'
    this.id = id
  }
}

/** Thrown when a template's day is not an integer from 1 to 31 (invariant 14). */
export class InvalidDayError extends Error {
  readonly day: number

  constructor(day: number) {
    super(`Day is not an integer in [${MIN_DAY_OF_MONTH}, ${MAX_DAY_OF_MONTH}]: ${day}`)
    this.name = 'InvalidDayError'
    this.day = day
  }
}

// ------------------------------------------------------------------ entries

/**
 * What a caller supplies to create an entry. The month is not in it — it
 * follows from the date, so the two cannot disagree — and neither is a
 * `recurrenceId`: a rule's rows are derived, never stored.
 */
export type EntryDraft<T extends StoredEntry> = Omit<
  T,
  'id' | 'month' | 'createdAt' | 'updatedAt' | 'recurrenceId'
>

/** The optional fields an edit may clear by setting them to `undefined`. */
const CLEARABLE_KEYS: ReadonlySet<string> = new Set(['description', 'cardId', 'tagIds'])

/** What an edit may change: anything in the draft. */
export type EntryChanges<T extends StoredEntry> = Partial<EntryDraft<T>>

/** A new entry from its draft, filed under the month of its date. */
export function makeEntry<T extends StoredEntry>(
  draft: EntryDraft<T>,
  id: Uuid,
  now: Timestamp,
): T {
  // Dropped at runtime too: a whole entry passed as a draft type-checks, and
  // its link would land in storage.
  const { recurrenceId: _link, ...fields } = draft as EntryDraft<T> & { recurrenceId?: Uuid }
  return {
    ...fields,
    id,
    month: monthOfDate(draft.date),
    createdAt: now,
    updatedAt: now,
  } as T
}

/** The entry `id` in `month`, or `EntryNotFoundError`. */
export function requireEntry<T extends StoredEntry>(
  byMonth: EntriesByMonth<T>,
  month: Month,
  id: Uuid,
): T {
  const entry = byMonth[month]?.find((e) => e.id === id)
  if (entry === undefined) throw new EntryNotFoundError(id)
  return entry
}

/** `entry` appended to its month's bucket. */
export function addEntry<T extends StoredEntry>(
  byMonth: EntriesByMonth<T>,
  entry: T,
): EntriesByMonth<T> {
  return { ...byMonth, [entry.month]: [...(byMonth[entry.month] ?? []), entry] }
}

/**
 * The entry `id` taken out of `month`. A bucket left empty is dropped, so a
 * month nobody wrote in has no key — the same as one never touched.
 */
export function removeEntry<T extends StoredEntry>(
  byMonth: EntriesByMonth<T>,
  month: Month,
  id: Uuid,
): EntriesByMonth<T> {
  requireEntry(byMonth, month, id)
  const rest = (byMonth[month] ?? []).filter((e) => e.id !== id)
  const { [month]: _dropped, ...others } = byMonth
  return (rest.length === 0 ? others : { ...others, [month]: rest }) as EntriesByMonth<T>
}

/**
 * The entry `id` in `month` with `changes` applied and `updatedAt` moved to
 * `now`. A new date in another month moves the entry to that month's bucket,
 * where it goes last; in the same month it keeps its place.
 *
 * A key set to `undefined` clears that optional field — the way a form says
 * "no description" or "no card". A required field set to `undefined` keeps
 * its value: the type cannot tell the two apart, and an entry with no name or
 * date is not one the store may hold.
 */
export function updateEntry<T extends StoredEntry>(
  byMonth: EntriesByMonth<T>,
  month: Month,
  id: Uuid,
  changes: EntryChanges<T>,
  now: Timestamp,
): EntriesByMonth<T> {
  const current = requireEntry(byMonth, month, id)
  const merged: Record<string, unknown> = { ...current, updatedAt: now }
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'recurrenceId') continue
    if (value !== undefined) merged[key] = value
    else if (CLEARABLE_KEYS.has(key)) delete merged[key]
  }
  const next = { ...merged, month: monthOfDate(merged.date as IsoDate) } as T
  if (next.month === month) {
    return {
      ...byMonth,
      [month]: (byMonth[month] ?? []).map((e) => (e.id === id ? next : e)),
    }
  }
  return addEntry(removeEntry(byMonth, month, id), next)
}

// -------------------------------------------------------------------- rules

/** The rule `id`, or `RecurrenceNotFoundError`. */
export function requireRule(rules: readonly Recurrence[], id: Uuid): Recurrence {
  const rule = rules.find((r) => r.id === id)
  if (rule === undefined) throw new RecurrenceNotFoundError(id)
  return rule
}

/**
 * `rules` with the rule `id` replaced, in its place, by `replacement` — none to
 * delete it, one to change it, two for a split.
 */
export function replaceRule(
  rules: readonly Recurrence[],
  id: Uuid,
  replacement: readonly Recurrence[],
): Recurrence[] {
  requireRule(rules, id)
  return rules.flatMap((r) => (r.id === id ? replacement : [r]))
}

function assertDay(template: Partial<RecurrenceTemplate>): void {
  const { day } = template
  if (
    day !== undefined &&
    (!Number.isInteger(day) || day < MIN_DAY_OF_MONTH || day > MAX_DAY_OF_MONTH)
  ) {
    throw new InvalidDayError(day)
  }
}

function assertEndNotBeforeStart(startMonth: Month, endMonth: Month | null): void {
  if (endMonth !== null && diffMonths(startMonth, endMonth) < 0) {
    throw new MonthOutsideRecurrenceError(endMonth)
  }
}

/** What a caller supplies to create a rule from the entry form. */
export type RuleDraft = Pick<Recurrence, 'kind' | 'startMonth' | 'endMonth' | 'template'>

/**
 * A new rule with no exceptions. An end before the start is rejected — the
 * rule would end before its first occurrence — and so is a day outside 1–31.
 */
export function makeRule(draft: RuleDraft, id: Uuid): Recurrence {
  assertDay(draft.template)
  assertEndNotBeforeStart(draft.startMonth, draft.endMonth)
  return { ...draft, id, exceptions: {} }
}

/**
 * Moves the rule's end — later, earlier or to none. It is a property of the
 * rule, not of a month, so it asks no scope question (`docs/decisions.md`). An
 * end before the start is rejected, and exceptions past the new end are
 * dropped, as `closeAt` drops them.
 */
export function setRuleEnd(rule: Recurrence, endMonth: Month | null): Recurrence {
  assertEndNotBeforeStart(rule.startMonth, endMonth)
  if (endMonth === null) return { ...rule, endMonth }
  return closeAt({ ...rule, endMonth: null }, endMonth)
}

/**
 * "<mês> em diante" on edit: from `month` on, the rule has `template`. At the
 * rule's first month that is the whole rule, so it is changed in place; later,
 * the rule is split at `month` and the new half gets the template. Months
 * before `month` keep their rows as they were.
 *
 * Returns what replaces the rule: one rule, or the two halves of a split.
 */
export function editRuleFrom(
  rule: Recurrence,
  month: Month,
  template: RecurrenceTemplate,
  nextId: Uuid,
): Recurrence[] {
  assertDay(template)
  // M's own exception goes: the user edited M's row, so M shows the edit. Kept,
  // an override there would sit on top of the new template and hide it.
  if (month === rule.startMonth) return [clearException({ ...rule, template }, month)]
  const [before, after] = splitAt(rule, month, nextId)
  return [before, clearException({ ...after, template }, month)]
}

/**
 * "<mês> em diante" on delete: the rule ends at the month before `month`. At
 * the rule's first month nothing is left, and the rule is deleted (`[]`).
 */
export function deleteRuleFrom(rule: Recurrence, month: Month): Recurrence[] {
  if (!covers(rule, month)) throw new MonthOutsideRecurrenceError(month)
  if (month === rule.startMonth) return []
  return [closeAt(rule, previousMonth(month))]
}

/**
 * "Restaurar" and the skip's Desfazer: the month follows the rule again. A
 * month with no exception is left as it is.
 */
export function clearException(rule: Recurrence, month: Month): Recurrence {
  if (rule.exceptions[month] === undefined) return rule
  const { [month]: _cleared, ...exceptions } = rule.exceptions
  return { ...rule, exceptions: exceptions as Recurrence['exceptions'] }
}

/**
 * Thrown when a change would break invariant 15 for a stored entry linked to a
 * rule: its rule gone, or now producing the row for the entry's month too.
 * Only an imported entry carries a link, so this guards imported data from the
 * actions, instead of letting an action leave state an import would refuse.
 */
export class RecurrenceLinkError extends Error {
  readonly entryId: Uuid

  constructor(entryId: Uuid) {
    super(`Change breaks the link of entry ${entryId} to its rule`)
    this.name = 'RecurrenceLinkError'
    this.entryId = entryId
  }
}

/** Throws `RecurrenceLinkError` for the first linked entry invariant 15 rejects. */
export function assertLinksHold(
  groups: readonly { kind: Recurrence['kind']; byMonth: EntriesByMonth<LedgerEntry> }[],
  rules: readonly Recurrence[],
): void {
  for (const { kind, byMonth } of groups) {
    for (const entry of Object.values(byMonth).flat()) {
      if (entry.recurrenceId === undefined) continue
      const rule = rules.find((r) => r.id === entry.recurrenceId)
      if (rule === undefined || rule.kind !== kind || producesRowIn(rule, entry.month)) {
        throw new RecurrenceLinkError(entry.id)
      }
    }
  }
}

/**
 * Thrown when an income, or an income rule's template or override, names a
 * card (invariant 16). Income is not paid by card: a `cardId` on one would put
 * money coming in on a card bill.
 */
export class IncomeCardError extends Error {
  readonly id: Uuid

  constructor(id: Uuid) {
    super(`Income names a card: ${id}`)
    this.name = 'IncomeCardError'
    this.id = id
  }
}

/** Whether a value typed as an income carries a `cardId` anyway — a cast or an import put it there. */
function namesCard(value: object): boolean {
  return (value as { cardId?: unknown }).cardId != null
}

/** Throws `IncomeCardError` for the first income, income template or income override invariant 16 rejects. */
export function assertIncomeHasNoCard(
  incomes: EntriesByMonth<Income>,
  rules: readonly Recurrence[],
): void {
  for (const income of Object.values(incomes).flat()) {
    if (namesCard(income)) throw new IncomeCardError(income.id)
  }
  for (const rule of rules) {
    if (rule.kind !== 'income') continue
    const overrides = Object.values(rule.exceptions).flatMap((e) =>
      'override' in e ? [e.override] : [],
    )
    if ([rule.template, ...overrides].some(namesCard)) throw new IncomeCardError(rule.id)
  }
}

// --------------------------------------------------------------------- read

/**
 * One row of a month's list: a stored entry, a rule's occurrence, or — in an
 * expense list only — an installment plan's month. A savings list holds
 * stored entries only (`monthly-view.ts`, `savingsRows`).
 */
export type MonthRow<T extends StoredEntry> =
  | { source: 'entry'; date: IsoDate; entry: T }
  | { source: 'rule'; date: IsoDate; occurrence: RecurrenceOccurrence }
  | { source: 'installment'; date: IsoDate; occurrence: InstallmentOccurrence }

/**
 * The part of a card's typed bill that nothing entered explains — "Fatura —
 * outros" (`domain/card-bills.ts`). Not a `MonthRow`: no entry is behind it,
 * so the entry form and the entry deletion cannot take one.
 */
export type BillRow = {
  source: 'bill'
  date: IsoDate
  bill: CardBill
  /** The instalments due and the entries on the card that month, added up. */
  known: Cents
  /** `bill.total − known`, and zero when what is known already exceeds the total. */
  remainder: Cents
}

/** Any row of the Despesas column. */
export type ExpenseRow = MonthRow<Expense> | BillRow

/** What a row shows, whether a stored entry or a rule's occurrence carries it. */
export type RowFields = {
  name: string
  amount: Cents
  categoryId: CategoryId
}

/**
 * A row's name, amount and category — the entry's own, the template in effect
 * that month, or the installment plan's, at one instalment's amount. A bill's
 * remainder has no name and no category of its own: the screen words it, and
 * `spendingBreakdown` gives it its own line.
 */
export function rowFields<T extends StoredEntry>(row: MonthRow<T> | BillRow): RowFields {
  if (row.source === 'bill') {
    return { name: '', amount: row.remainder, categoryId: SYSTEM_CATEGORY_IDS.expense }
  }
  if (row.source === 'installment') {
    const { name, amountPerInstallment, categoryId } = row.occurrence.installment
    return { name, amount: amountPerInstallment, categoryId }
  }
  const source = row.source === 'entry' ? row.entry : row.occurrence.template
  return { name: source.name, amount: source.amount, categoryId: source.categoryId }
}

/**
 * A month's rows of one kind: its stored entries, the occurrences of the rules
 * of that kind and, for expenses, the installment plans' months — each once,
 * in date order. On the same date entries come first, then occurrences, then
 * instalments, and each keeps its own order otherwise.
 *
 * Counting once is the invariant's job, not this function's: a stored entry
 * is never its rule's occurrence (invariant 15), so the two sets are disjoint.
 * A plan is not a rule: its months are derived whatever the horizon.
 */
export function monthRows<T extends LedgerEntry>(
  entries: readonly T[] | undefined,
  rules: readonly Recurrence[],
  kind: Recurrence['kind'],
  month: Month,
  horizon: Month,
  installments: readonly Installment[] = [],
): MonthRow<T>[] {
  const stored = (entries ?? []).map((entry): MonthRow<T> => ({
    source: 'entry',
    date: entry.date,
    entry,
  }))
  const derived = expandMonth(
    rules.filter((r) => r.kind === kind),
    month,
    horizon,
  ).map((occurrence): MonthRow<T> => ({ source: 'rule', date: occurrence.date, occurrence }))
  const planned =
    kind === 'expense'
      ? installmentsIn(installments, month).map((occurrence): MonthRow<T> => ({
          source: 'installment',
          date: occurrence.date,
          occurrence,
        }))
      : []
  return [...stored, ...derived, ...planned].toSorted((a, b) => a.date.localeCompare(b.date))
}

/** The first month the rule produces a row in, or `null` when it skips every month it covers. */
function firstRuleMonth(rule: Recurrence): Month | null {
  let month = rule.startMonth
  // Ends: only the months in `exceptions` can be skipped, and there are finitely many.
  while (covers(rule, month)) {
    if (producesRowIn(rule, month)) return month
    month = nextMonth(month)
  }
  return null
}

/**
 * The first month anything has a row in — a stored entry of any kind, a card's bill, a rule's
 * occurrence or an installment plan's month — or `null` when nothing has one.
 * It can be in the future: a plan may start next month.
 */
export function firstMonthWithRows(
  buckets: readonly Record<Month, { month: Month }[]>[],
  rules: readonly Recurrence[],
  installments: readonly Installment[],
): Month | null {
  const months = [
    ...buckets.flatMap((byMonth) =>
      Object.values(byMonth).flatMap((entries) => entries.slice(0, 1).map((entry) => entry.month)),
    ),
    ...rules.flatMap((rule) => firstRuleMonth(rule) ?? []),
    ...installments.map((installment) => installment.startMonth),
  ]
  // `YYYY-MM`, zero-padded: string order is calendar order.
  return months.toSorted()[0] ?? null
}
