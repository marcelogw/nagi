import { dateInMonth, dayOfMonth, monthOfDate, type IsoDate } from './date'
import {
  CLEARABLE_TEMPLATE_KEYS,
  type CardId,
  type Category,
  type CategoryId,
  type CategoryType,
  type Expense,
  type Installment,
  type InstallmentOccurrence,
  type Income,
  type RecurrenceException,
  type RecurrenceOverride,
  type RecurrenceTemplate,
  type SavingsEntry,
} from './entities'
import type { Uuid } from './ids'
import { editedStartMonth, type InstallmentChanges, type InstallmentDraft } from './installments'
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

/** "Pagamento", for an expense on a card: paid at once, or an installment plan. */
export type Payment = 'upfront' | 'installments'

/** The count "Parcelas" opens on — the one the approved frame draws ("12×"). */
export const DEFAULT_INSTALLMENT_COUNT = 12

/** A form not on Parcelado, with "Parcelas" ready on its default. */
const upfront = { payment: 'upfront', installmentCount: DEFAULT_INSTALLMENT_COUNT } as const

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
  /** "Cartão", inside "Adicionar detalhes": `null` is no card. Read only for an expense. */
  cardId: CardId | null
  /** "Nota", inside "Adicionar detalhes" — the entry's optional `description`. */
  description: string
  /** "Pagamento". Read only while `paysInInstallments` holds. */
  payment: Payment
  /** "Parcelas", 2–48. Read only while `paysInInstallments` holds. */
  installmentCount: number
}

/**
 * Whether the values save an installment plan: Parcelado, on a card, for an
 * expense entered once. A rule and a plan are two schedules, so "Todo mês"
 * hides Pagamento and the count with it.
 */
export function paysInInstallments(values: EntryFormValues): boolean {
  return (
    values.type === 'expense' &&
    values.repeat === 'once' &&
    values.cardId !== null &&
    values.payment === 'installments'
  )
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
  /** Absent: no card. Only an expense carries one (invariant 16). */
  cardId?: CardId
  /** The note, trimmed; absent when blank. */
  description?: string
  /** Present when the values save an installment plan: its number of instalments. */
  installmentCount?: number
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
  // Income is never paid by card and savings are not spent (invariant 16): a
  // card picked before switching segment is not carried over.
  const cardId = values.type === 'expense' ? (values.cardId ?? undefined) : undefined
  const description = values.description.trim()
  const installmentCount = paysInInstallments(values) ? values.installmentCount : undefined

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
      ...(cardId !== undefined && { cardId }),
      ...(description !== '' && { description }),
      ...(installmentCount !== undefined && { installmentCount }),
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
type FormFields = Pick<
  ValidEntry,
  'date' | 'name' | 'amount' | 'categoryId' | 'cardId' | 'description'
>

/** The optional fields "Adicionar detalhes" edits: a key set to `undefined` clears one. */
const DETAIL_KEYS = CLEARABLE_TEMPLATE_KEYS

/**
 * The form's fields of `entry` that differ from `current` — the change an edit
 * makes. A card or note taken away is the key set to `undefined`, which is how
 * `updateEntry` clears an optional field.
 */
function changedFields(current: FormFields, entry: ValidEntry): Partial<FormFields> {
  const changes: Partial<FormFields> = {}
  if (entry.date !== current.date) changes.date = entry.date
  if (entry.name !== current.name) changes.name = entry.name
  if (entry.amount !== current.amount) changes.amount = entry.amount
  if (entry.categoryId !== current.categoryId) changes.categoryId = entry.categoryId
  for (const key of DETAIL_KEYS) {
    if (entry[key] !== current[key]) Object.assign(changes, { [key]: entry[key] })
  }
  return changes
}

/**
 * The template fields the form edits. As in `changedFields`, a card or note
 * taken away is its key set to `undefined`; `withEdits` drops it.
 */
type TemplateEdits = Partial<
  Pick<RecurrenceTemplate, 'name' | 'day' | 'amount' | 'categoryId' | 'cardId' | 'description'>
>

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
  for (const key of DETAIL_KEYS) {
    if (entry[key] !== template[key]) Object.assign(edits, { [key]: entry[key] })
  }
  return edits
}

/**
 * `base` with `edits` over it. A key the edits clear is left out rather than
 * stored as `undefined`, which a template never holds (it does not survive a
 * reload, and an override refuses it).
 */
export function withEdits(base: RecurrenceTemplate, edits: TemplateEdits): RecurrenceTemplate {
  const next: Partial<Record<keyof RecurrenceTemplate, unknown>> = { ...base, ...edits }
  for (const key of DETAIL_KEYS) if (next[key] === undefined) delete next[key]
  return next as RecurrenceTemplate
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
  const override: Record<string, unknown> = Object.fromEntries(keys.map((key) => [key, next[key]]))
  // A card or note the template holds and `next` does not is cleared for the
  // month with `null` ("An override clears an optional field with null").
  for (const key of CLEARABLE_TEMPLATE_KEYS) {
    if (template[key] !== undefined && next[key] === undefined) override[key] = null
  }
  return { override: override as RecurrenceOverride }
}

/** The single entry a conversion to once leaves in month M, before the form's edits. */
function occurrenceFields(occurrence: RecurrenceOccurrence): FormFields {
  const { template } = occurrence
  return {
    date: occurrence.date,
    name: template.name,
    amount: template.amount,
    categoryId: template.categoryId,
    ...(template.cardId !== undefined && { cardId: template.cardId }),
    ...(template.description !== undefined && { description: template.description }),
  }
}

/**
 * A new income or expense, with the kind and the draft's shape tied together:
 * only an expense draft may carry a card, so the store's `createEntry` can
 * refuse one on an income at compile time.
 */
export type KindedDraft =
  { kind: 'income'; draft: EntryDraft<Income> } | { kind: 'expense'; draft: EntryDraft<Expense> }

/** An edit of an income or expense, its kind tied to its changes as in `KindedDraft`. */
export type KindedChanges =
  | { kind: 'income'; changes: EntryChanges<Income> }
  | { kind: 'expense'; changes: EntryChanges<Expense> }

function kindedDraft(kind: RuleKind, draft: EntryDraft<Expense>): KindedDraft {
  if (kind === 'expense') return { kind, draft }
  const { cardId: _card, ...income } = draft
  return { kind, draft: income }
}

function kindedChanges(kind: RuleKind, changes: EntryChanges<Expense>): KindedChanges {
  if (kind === 'expense') return { kind, changes }
  const { cardId: _card, ...income } = changes
  return { kind, changes: income }
}

/** The entry fields of `fields`, with the card or note left out when absent. */
function entryDraftOf(fields: FormFields): EntryDraft<Expense> {
  const { cardId, description, ...rest } = fields
  return {
    ...rest,
    ...(cardId !== undefined && { cardId }),
    ...(description !== undefined && { description }),
  }
}

/**
 * What a save does, as the ledger actions it becomes. The form runs it; the
 * only one that may stop to ask is `editRule` with `scope: 'ask'`.
 */
export type SavePlan =
  | ({ action: 'createEntry' } & KindedDraft)
  | { action: 'createRule'; draft: RuleDraft }
  | { action: 'createSavingsEntry'; draft: EntryDraft<SavingsEntry> }
  | { action: 'createInstallment'; draft: InstallmentDraft }
  | {
      /** An edit of a plan applies to the whole plan ("An installment plan is edited as a whole"). */
      action: 'updateInstallment'
      /** The plan as it was, for the form's warning about months already past. */
      installment: Installment
      changes: InstallmentChanges
    }
  | ({
      action: 'updateEntry'
      month: Month
      id: Uuid
      /** Once → every month: after the changes, the entry becomes the first month of a rule. */
      toRule: { month: Month; endMonth: Month | null } | null
    } & KindedChanges)
  | { action: 'updateSavingsEntry'; month: Month; id: Uuid; changes: EntryChanges<SavingsEntry> }
  | ({
      /** Every month → once at M, then the form's changes on the entry M becomes. */
      action: 'convertToEntry'
      ruleId: Uuid
      month: Month
    } & KindedChanges)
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
  const { type: _type, repeat: _repeat, endMonth: _end, ...fields } = entry
  const { cardId: _card, ...savings } = entryDraftOf(fields)
  if (entry.type === 'savings') {
    return { action: 'createSavingsEntry', draft: { ...savings, confirmed: true } }
  }
  if (entry.installmentCount !== undefined && entry.cardId !== undefined) {
    return {
      action: 'createInstallment',
      draft: {
        name: entry.name,
        cardId: entry.cardId,
        categoryId: entry.categoryId,
        day: dayOfMonth(entry.date),
        totalInstallments: entry.installmentCount,
        amountPerInstallment: entry.amount,
        startMonth: monthOfDate(entry.date),
        ...(entry.description !== undefined && { description: entry.description }),
      },
    }
  }
  if (entry.repeat === 'once') {
    return { action: 'createEntry', ...kindedDraft(entry.type, entryDraftOf(fields)) }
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
        ...(entry.cardId !== undefined && { cardId: entry.cardId }),
        ...(entry.description !== undefined && { description: entry.description }),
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
      ruleId: rule.id,
      month: occurrence.month,
      ...kindedChanges(kind, changedFields(occurrenceFields(occurrence), entry)),
    }
  }
  const edits = templateEdits(occurrence, entry)
  const edited = Object.keys(edits).length > 0
  const template = edited ? withEdits(occurrence.template, edits) : null
  const onwards = edited ? withEdits(rule.template, edits) : null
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
 * The plan for an edit made from one month of an installment plan: the whole
 * plan changes. Moving this month's date moves the first month by as many
 * months, and a new day is the plan's; as for a rule, an unmoved date keeps
 * the plan's own day, which a short month may have clamped. A plan keeps its
 * card: the form offers no "Sem cartão" for one.
 */
function planInstallment(occurrence: InstallmentOccurrence, entry: ValidEntry): SavePlan | null {
  const plan = occurrence.installment
  const moved = entry.date !== occurrence.date
  const next: InstallmentDraft = {
    name: entry.name,
    cardId: entry.cardId ?? plan.cardId,
    categoryId: entry.categoryId,
    day: moved ? dayOfMonth(entry.date) : plan.day,
    totalInstallments: entry.installmentCount ?? plan.totalInstallments,
    amountPerInstallment: entry.amount,
    startMonth: editedStartMonth(occurrence, monthOfDate(entry.date)),
    description: entry.description,
  }
  const changes = Object.fromEntries(
    (Object.keys(next) as (keyof InstallmentDraft)[])
      .filter((key) => next[key] !== plan[key])
      .map((key) => [key, next[key]]),
  ) as InstallmentChanges
  if (Object.keys(changes).length === 0) return null
  return { action: 'updateInstallment', installment: plan, changes }
}

/**
 * The plan for saving `entry` over `target` (absent: a new entry). `null` when
 * the save would change nothing, so the form only closes.
 */
export function planSave(target: EditTarget | undefined, entry: ValidEntry): SavePlan | null {
  if (target === undefined) return planCreate(entry)

  if (target.kind === 'savings') {
    const { cardId: _card, ...changes } = changedFields(target.entry, entry)
    if (Object.keys(changes).length === 0) return null
    return { action: 'updateSavingsEntry', month: target.entry.month, id: target.entry.id, changes }
  }

  const { row } = target
  if (row.source === 'rule') return planRuleMonth(target.kind, row.occurrence, entry)
  if (row.source === 'installment') return planInstallment(row.occurrence, entry)

  const changes = changedFields(row.entry, entry)
  const toRule =
    entry.repeat === 'monthly' ? { month: monthOfDate(entry.date), endMonth: entry.endMonth } : null
  if (toRule === null && Object.keys(changes).length === 0) return null
  return {
    action: 'updateEntry',
    month: row.entry.month,
    id: row.entry.id,
    toRule,
    ...kindedChanges(target.kind, changes),
  }
}

/** Which way a save converts the edited entry, shown as the form's notice line. */
export type Conversion = 'toRule' | 'toEntry'

/** The conversion `repeat` asks of `target`, or `null` when it keeps its shape. */
export function conversionOf(target: EditTarget | undefined, repeat: Repeat): Conversion | null {
  if (target === undefined || target.kind === 'savings') return null
  if (target.row.source === 'entry') return repeat === 'monthly' ? 'toRule' : null
  // A plan stays a plan: the form shows no "Repete" for one.
  if (target.row.source === 'installment') return null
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
      cardId: null,
      description: '',
      ...upfront,
    }
  }
  const once = { repeat: 'once' as const, endMonth: null, ...upfront }
  if (target.kind === 'savings') {
    const { entry } = target
    return { type: 'savings', ...valuesOfFields(entry), ...once }
  }
  const { row } = target
  if (row.source === 'entry') return { type: target.kind, ...valuesOfFields(row.entry), ...once }
  if (row.source === 'installment') {
    const { installment: plan, date } = row.occurrence
    return {
      type: 'expense',
      ...valuesOfFields({
        date,
        name: plan.name,
        amount: plan.amountPerInstallment,
        categoryId: plan.categoryId,
        cardId: plan.cardId,
        ...(plan.description !== undefined && { description: plan.description }),
      }),
      ...once,
      payment: 'installments',
      installmentCount: plan.totalInstallments,
    }
  }
  const { occurrence } = row
  return {
    type: target.kind,
    ...valuesOfFields(occurrenceFields(occurrence)),
    repeat: 'monthly',
    endMonth: occurrence.recurrence.endMonth,
    ...upfront,
  }
}

function valuesOfFields(fields: FormFields) {
  return {
    amount: { status: 'valid', cents: fields.amount } satisfies ParsedAmount,
    categoryId: fields.categoryId,
    date: fields.date,
    name: fields.name,
    cardId: fields.cardId ?? null,
    description: fields.description ?? '',
  }
}
