import { dateInMonth, dayOfMonth, monthOfDate, type IsoDate } from './date'
import type {
  Category,
  CategoryId,
  CategoryType,
  Expense,
  Income,
  RecurrenceException,
  RecurrenceTemplate,
  SavingsEntry,
} from './entities'
import type { Uuid } from './ids'
import type { EntryChanges, EntryDraft, MonthRow, RuleDraft } from './ledger'
import type { Cents, ParsedAmount } from './money'
import { diffMonths, range, type Month } from './month'
import type { RecurrenceOccurrence } from './recurrence'

/**
 * The entry form as rules: what makes its values savable, and which ledger
 * actions a save becomes. Pure — the form component holds the values in
 * `useState` and the store runs the actions (`docs/decisions.md`, "Entry forms
 * stay on `useState`; no zod, no react-hook-form").
 *
 * The recurrence half follows "A recurring entry is made and changed from the
 * entry form" and "A single entry and a rule convert into each other at the
 * month being edited".
 */

/** The form's "Repete": once, or every month — a rule. */
export type Repeat = 'once' | 'monthly'

/** The entry kinds a rule can produce — the two the "Repete" field exists for. */
type RuleKind = 'income' | 'expense'

/**
 * What the form edits: a stored income or expense, a rule's occurrence (both as
 * the monthly view's `MonthRow`), or a savings entry. Absent means a new entry.
 */
export type EditTarget =
  | { kind: 'income'; row: MonthRow<Income> }
  | { kind: 'expense'; row: MonthRow<Expense> }
  | { kind: 'savings'; entry: SavingsEntry }

/** The values on screen. The segment is a category type — the same three values. */
export type EntryFormValues = {
  type: CategoryType
  amount: ParsedAmount
  categoryId: CategoryId | null
  date: IsoDate | null
  name: string
  repeat: Repeat
  /** "Termina": `null` is "Não termina". Read only while repeating. */
  endMonth: Month | null
}

/** Why a field cannot be saved. Each one is worded by the form's catalogue. */
export type EntryFormErrors = {
  amount?: 'required' | 'unreadable' | 'negative'
  categoryId?: 'required'
  date?: 'required' | 'outsideMonth'
  name?: 'required'
  endMonth?: 'beforeStart'
}

/** Values that passed `validateEntryForm`: every field present, the name trimmed. */
export type ValidEntry = {
  type: CategoryType
  amount: Cents
  categoryId: CategoryId
  date: IsoDate
  name: string
  repeat: Repeat
  endMonth: Month | null
}

export type EntryFormResult =
  { ok: true; entry: ValidEntry } | { ok: false; errors: EntryFormErrors }

type ValidationContext = {
  categories: readonly Category[]
  /**
   * Set when editing month M of a rule. While it keeps repeating, the row is
   * M's: its date picks the rule's day, and a date in another month would be
   * a different month's row.
   */
  ruleMonth?: Month
}

/**
 * Whether the values can be saved, and if so, as what.
 *
 * An amount of zero is allowed — it is a value somebody chose — and a negative
 * one is not (invariant 2). The category must be one of the segment's type, so
 * switching segment cannot carry an expense category into an income. Savings
 * never repeat ("Recurring savings are out of v1"): the field is hidden, and
 * its value is read as once.
 */
export function validateEntryForm(
  values: EntryFormValues,
  { categories, ruleMonth }: ValidationContext,
): EntryFormResult {
  const errors: EntryFormErrors = {}
  const repeat: Repeat = values.type === 'savings' ? 'once' : values.repeat
  const { amount, date } = values

  if (amount.status === 'empty') errors.amount = 'required'
  else if (amount.status === 'invalid') errors.amount = 'unreadable'
  else if (amount.cents < 0) errors.amount = 'negative'

  const category = categories.find((c) => c.id === values.categoryId)
  if (category === undefined || category.type !== values.type) errors.categoryId = 'required'

  const name = values.name.trim()
  if (name === '') errors.name = 'required'

  if (date === null) errors.date = 'required'
  else if (repeat === 'monthly' && ruleMonth !== undefined && monthOfDate(date) !== ruleMonth) {
    errors.date = 'outsideMonth'
  }

  if (repeat === 'monthly' && date !== null && values.endMonth !== null) {
    const start = ruleMonth ?? monthOfDate(date)
    if (diffMonths(start, values.endMonth) < 0) errors.endMonth = 'beforeStart'
  }

  // The three narrowings are implied by an empty `errors`; spelled out so the
  // compiler sees them too, without a cast.
  if (
    Object.keys(errors).length > 0 ||
    amount.status !== 'valid' ||
    category === undefined ||
    date === null
  ) {
    return { ok: false, errors }
  }
  return {
    ok: true,
    entry: {
      type: values.type,
      amount: amount.cents,
      categoryId: category.id,
      date,
      name,
      repeat,
      endMonth: repeat === 'monthly' ? values.endMonth : null,
    },
  }
}

/**
 * The date a new entry starts on in `month`: today when today is in it, the
 * month's first day otherwise — a form opened on another month's page is about
 * that month.
 */
export function defaultEntryDate(month: Month, today: IsoDate): IsoDate {
  return monthOfDate(today) === month ? today : dateInMonth(month, 1)
}

/**
 * The months "Termina" offers: from the rule's first month to the horizon — a
 * month past it is one nobody can navigate to. A stored end outside that run
 * is kept on the list, so the field never shows an end the rule does not have;
 * one before the start is refused on save (`beforeStart`).
 */
export function endMonthOptions(start: Month, horizon: Month, current: Month | null): Month[] {
  const last = current !== null && diffMonths(horizon, current) > 0 ? current : horizon
  const run = diffMonths(start, last) < 0 ? [] : range(start, last)
  return current !== null && diffMonths(start, current) < 0 ? [current, ...run] : run
}

/** How many months a rule from `start` to `end` covers, both included. */
export function monthsCovered(start: Month, end: Month): number {
  return diffMonths(start, end) + 1
}

/** The fields the form edits, as an entry holds them. */
type FormFields = Pick<ValidEntry, 'date' | 'name' | 'amount' | 'categoryId'>

/** The form's fields of `entry` that differ from `current` — the change an edit makes. */
function changedFields(current: FormFields, entry: ValidEntry): Partial<FormFields> {
  const changes: Partial<FormFields> = {}
  if (entry.date !== current.date) changes.date = entry.date
  if (entry.name !== current.name) changes.name = entry.name
  if (entry.amount !== current.amount) changes.amount = entry.amount
  if (entry.categoryId !== current.categoryId) changes.categoryId = entry.categoryId
  return changes
}

/** The template fields the form edits. */
type TemplateEdits = Partial<Pick<RecurrenceTemplate, 'name' | 'day' | 'amount' | 'categoryId'>>

/**
 * What an occurrence's edit changes in the template, and only that. The day is
 * a change only when the date moved: a day-31 rule's February row shows the
 * 28th, and that clamp is applied on derivation, never stored — reading it
 * back as the rule's day would move every later month.
 */
export function templateEdits(occurrence: RecurrenceOccurrence, entry: ValidEntry): TemplateEdits {
  const { template } = occurrence
  const edits: TemplateEdits = {}
  if (entry.name !== template.name) edits.name = entry.name
  if (entry.date !== occurrence.date) edits.day = dayOfMonth(entry.date)
  if (entry.amount !== template.amount) edits.amount = entry.amount
  if (entry.categoryId !== template.categoryId) edits.categoryId = entry.categoryId
  return edits
}

/** Whether a template key holds the same value in both. Tags compare by their ids, in order. */
function sameValue(a: RecurrenceTemplate, b: RecurrenceTemplate, key: keyof RecurrenceTemplate) {
  return JSON.stringify(a[key]) === JSON.stringify(b[key])
}

/**
 * "Só <mês>" on edit: the override that makes the month read `next` on top of
 * the rule's own template — only the keys that differ from it. Equal to the
 * template, it is empty, which `setException` stores as no exception.
 */
export function overrideFor(
  template: RecurrenceTemplate,
  next: RecurrenceTemplate,
): RecurrenceException {
  const keys = (Object.keys(next) as (keyof RecurrenceTemplate)[]).filter(
    (key) => !sameValue(template, next, key),
  )
  return { override: Object.fromEntries(keys.map((key) => [key, next[key]])) }
}

/** The single entry a conversion to once leaves in month M, before the form's edits. */
function occurrenceFields(occurrence: RecurrenceOccurrence): FormFields {
  return {
    date: occurrence.date,
    name: occurrence.template.name,
    amount: occurrence.template.amount,
    categoryId: occurrence.template.categoryId,
  }
}

/**
 * What a save does, as the ledger actions it becomes. The form runs it; the
 * only one that may stop to ask is `editRule` with `scope: 'ask'`.
 */
export type SavePlan =
  | { action: 'createEntry'; kind: RuleKind; draft: EntryDraft<Income> }
  | { action: 'createRule'; draft: RuleDraft }
  | { action: 'createSavingsEntry'; draft: EntryDraft<SavingsEntry> }
  | {
      action: 'updateEntry'
      kind: RuleKind
      month: Month
      id: Uuid
      changes: EntryChanges<Income>
      /** Once → every month: after the changes, the entry becomes the first month of a rule. */
      toRule: { month: Month; endMonth: Month | null } | null
    }
  | { action: 'updateSavingsEntry'; month: Month; id: Uuid; changes: EntryChanges<SavingsEntry> }
  | {
      /** Every month → once at M, then the form's changes on the entry M becomes. */
      action: 'convertToEntry'
      kind: RuleKind
      ruleId: Uuid
      month: Month
      changes: EntryChanges<Income>
    }
  | {
      action: 'editRule'
      ruleId: Uuid
      month: Month
      /**
       * Month M as it reads after the edit — its override included — for "Só
       * <mês>"; `null` when only the end moved.
       */
      template: RecurrenceTemplate | null
      /**
       * The rule's own template with only the edited fields over it, for "<mês>
       * em diante": a one-month override is not copied into every later month.
       */
      onwards: RecurrenceTemplate | null
      /** The new end; `undefined` when it did not move. */
      endMonth: Month | null | undefined
      /**
       * `none` when only the end moved — a property of the rule, never asked
       * about. `whole` at the rule's first month, where "from here on" is the
       * whole rule. `ask` anywhere else: "Só <mês>" or "<mês> em diante".
       */
      scope: 'none' | 'whole' | 'ask'
    }

/** The plan for a new entry: single, rule or savings, by segment and "Repete". */
function planCreate(entry: ValidEntry): SavePlan {
  const fields = { date: entry.date, name: entry.name, amount: entry.amount }
  if (entry.type === 'savings') {
    return {
      action: 'createSavingsEntry',
      draft: { ...fields, categoryId: entry.categoryId, confirmed: true },
    }
  }
  if (entry.repeat === 'once') {
    return {
      action: 'createEntry',
      kind: entry.type,
      draft: { ...fields, categoryId: entry.categoryId },
    }
  }
  return {
    action: 'createRule',
    draft: {
      kind: entry.type,
      startMonth: monthOfDate(entry.date),
      endMonth: entry.endMonth,
      template: {
        name: entry.name,
        day: dayOfMonth(entry.date),
        amount: entry.amount,
        categoryId: entry.categoryId,
      },
    },
  }
}

/** The plan for month M of a rule: a conversion, an end, or a template from M on. */
function planRuleMonth(
  kind: RuleKind,
  occurrence: RecurrenceOccurrence,
  entry: ValidEntry,
): SavePlan | null {
  const rule = occurrence.recurrence
  if (entry.repeat === 'once') {
    return {
      action: 'convertToEntry',
      kind,
      ruleId: rule.id,
      month: occurrence.month,
      changes: changedFields(occurrenceFields(occurrence), entry),
    }
  }
  const edits = templateEdits(occurrence, entry)
  const edited = Object.keys(edits).length > 0
  const template = edited ? { ...occurrence.template, ...edits } : null
  const onwards = edited ? { ...rule.template, ...edits } : null
  const endMonth = entry.endMonth === rule.endMonth ? undefined : entry.endMonth
  if (template === null && endMonth === undefined) return null
  const scope = template === null ? 'none' : occurrence.month === rule.startMonth ? 'whole' : 'ask'
  return {
    action: 'editRule',
    ruleId: rule.id,
    month: occurrence.month,
    template,
    onwards,
    endMonth,
    scope,
  }
}

/**
 * The plan for saving `entry` over `target` (absent: a new entry). `null` when
 * the save would change nothing, so the form only closes.
 */
export function planSave(target: EditTarget | undefined, entry: ValidEntry): SavePlan | null {
  if (target === undefined) return planCreate(entry)

  if (target.kind === 'savings') {
    const changes = changedFields(target.entry, entry)
    if (Object.keys(changes).length === 0) return null
    return { action: 'updateSavingsEntry', month: target.entry.month, id: target.entry.id, changes }
  }

  const { row } = target
  if (row.source === 'rule') return planRuleMonth(target.kind, row.occurrence, entry)

  const changes = changedFields(row.entry, entry)
  const toRule =
    entry.repeat === 'monthly' ? { month: monthOfDate(entry.date), endMonth: entry.endMonth } : null
  if (toRule === null && Object.keys(changes).length === 0) return null
  return {
    action: 'updateEntry',
    kind: target.kind,
    month: row.entry.month,
    id: row.entry.id,
    changes,
    toRule,
  }
}

/** Which way a save converts the edited entry, shown as the form's notice line. */
export type Conversion = 'toRule' | 'toEntry'

/** The conversion `repeat` asks of `target`, or `null` when it keeps its shape. */
export function conversionOf(target: EditTarget | undefined, repeat: Repeat): Conversion | null {
  if (target === undefined || target.kind === 'savings') return null
  if (target.row.source === 'entry') return repeat === 'monthly' ? 'toRule' : null
  return repeat === 'once' ? 'toEntry' : null
}

/**
 * The values the form opens with. A new entry is an expense, once, on
 * `defaultEntryDate`; an edit opens with its own values — a rule's month with
 * that month's template in effect, repeating, and the rule's end.
 */
export function formValuesOf(
  target: EditTarget | undefined,
  month: Month,
  today: IsoDate,
): EntryFormValues {
  if (target === undefined) {
    return {
      type: 'expense',
      amount: { status: 'empty' },
      categoryId: null,
      date: defaultEntryDate(month, today),
      name: '',
      repeat: 'once',
      endMonth: null,
    }
  }
  const once = { repeat: 'once' as const, endMonth: null }
  if (target.kind === 'savings') {
    const { entry } = target
    return { type: 'savings', ...valuesOfFields(entry), ...once }
  }
  const { row } = target
  if (row.source === 'entry') return { type: target.kind, ...valuesOfFields(row.entry), ...once }
  const { occurrence } = row
  return {
    type: target.kind,
    ...valuesOfFields(occurrenceFields(occurrence)),
    repeat: 'monthly',
    endMonth: occurrence.recurrence.endMonth,
  }
}

function valuesOfFields(fields: FormFields) {
  return {
    amount: { status: 'valid', cents: fields.amount } satisfies ParsedAmount,
    categoryId: fields.categoryId,
    date: fields.date,
    name: fields.name,
  }
}
