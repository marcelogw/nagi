import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  Info,
  PiggyBank,
  Repeat,
} from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { AmountField } from '@/components/forms/AmountField'
import { CategorySelect } from '@/components/forms/CategorySelect'
import { DatePicker } from '@/components/forms/DatePicker'
import { Input } from '@/components/forms/Input'
import { SegmentedControl, type SegmentedOption } from '@/components/forms/SegmentedControl'
import { ConfirmAction, ConfirmDialog } from '@/components/overlays/ConfirmDialog'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { Button } from '@/components/ui/button'
import { CardNotFoundError } from '@/domain/creditCards'
import { dayOfMonth, monthOfDate, today } from '@/domain/date'
import type { CardId, CategoryType } from '@/domain/entities'
import {
  conversionOf,
  endMonthOptions,
  formValuesOf,
  monthsCovered,
  paysInInstallments,
  planSave,
  validateEntryForm,
  type EditTarget,
  type EntryFormErrors,
  type EntryFormValues,
  type Repeat as RepeatValue,
  type SavePlan,
} from '@/domain/entry-form'
import {
  editedStartMonth,
  installmentTotal,
  lastInstallmentMonth,
  rewritesPastMonths,
} from '@/domain/installments'
import { CategoryNotFoundError } from '@/domain/categories'
import { currentMonth, effectiveHorizon, nextMonth, type Month } from '@/domain/month'
import type { RecurrenceOccurrence } from '@/domain/recurrence'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { EntryDetails } from './EntryDetails'
import { runSavePlan, type EditScope } from './run-save-plan'

export type { EditTarget } from '@/domain/entry-form'

/** The example amount the "unreadable" message shows, in the reader's shape: 1.500,00. */
const EXAMPLE_AMOUNT_CENTS = 150000

/** The value "Termina" uses for "Não termina" — no month collides with it. */
const NO_END = 'never'

type EntryFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The month on screen. A new entry is dated in it; a rule's row is this month's. */
  month: Month
  /** What is being edited. Absent: a new entry. */
  target?: EditTarget
  /** Where focus goes on close when the row that opened the form is gone. */
  fallbackFocus?: () => HTMLElement | null
}

/**
 * "Novo lançamento" and "Editar lançamento" — one form for both, a bottom
 * sheet below the breakpoint and a modal from it up (`overlays.card.html`),
 * with the recurrence controls approved in the card 147 canvas.
 *
 * ```tsx
 * <EntryFormDialog open={open} onOpenChange={setOpen} month={month} />
 * <EntryFormDialog open={open} onOpenChange={setOpen} month={month}
 *   target={{ kind: 'expense', row }} />   // a MonthRow: stored entry or rule occurrence
 * <EntryFormDialog open={open} onOpenChange={setOpen} month={month}
 *   target={{ kind: 'savings', entry }} />
 * ```
 *
 * What a save does is `planSave` (`domain/entry-form.ts`): a single entry, a
 * rule, or a confirmed savings entry on create; on edit, the changes — and,
 * when "Repete" changed, the conversion its notice line announced. Editing a
 * rule's month past its first asks the scope question ("Só <mês>" or
 * "<mês> em diante") before writing; moving only the end never asks.
 *
 * The dialog closes itself after a save. Its values are read from `target`
 * each time it opens, so one instance serves every row of a screen.
 */
export function EntryFormDialog({
  open,
  onOpenChange,
  month,
  target,
  fallbackFocus,
}: EntryFormDialogProps) {
  const t = useTranslations('entryForm')
  const formId = useId()

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={target === undefined ? t('createTitle') : t('editTitle')}
      description={t('description')}
      fallbackFocus={fallbackFocus}
      data-testid="entry-form"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="lg"
            data-testid="entry-form-cancel"
            onClick={() => onOpenChange(false)}
          >
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} size="lg" data-testid="entry-form-save">
            {t('save')}
          </Button>
        </>
      }
      compactFooter={
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          data-testid="entry-form-save-compact"
        >
          {t('saveCompact')}
        </Button>
      }
    >
      {/* The dialog's content mounts on open and unmounts on close, so the
          form starts from `target` every time. */}
      <EntryForm
        formId={formId}
        month={month}
        target={target}
        onSaved={() => onOpenChange(false)}
      />
    </ModalSheet>
  )
}

type EntryFormProps = {
  formId: string
  month: Month
  target: EditTarget | undefined
  onSaved: () => void
}

type RuleEditPlan = Extract<SavePlan, { action: 'editRule' }>
type InstallmentEditPlan = Extract<SavePlan, { action: 'updateInstallment' }>

/** The month's occurrence, when the target is one of a rule's rows. */
function occurrenceOf(target: EditTarget | undefined): RecurrenceOccurrence | undefined {
  if (target === undefined || target.kind === 'savings') return undefined
  return target.row.source === 'rule' ? target.row.occurrence : undefined
}

function EntryForm({ formId, month, target, onSaved }: EntryFormProps) {
  const t = useTranslations('entryForm')
  const format = useFormatters()
  const categories = useCatalogStore((state) => state.categories)
  const cards = useCatalogStore((state) => state.creditCards)
  const storedHorizon = useLedgerStore((state) => state.horizon)

  const [values, setValues] = useState<EntryFormValues>(() => formValuesOf(target, month, today()))
  // Errors show after the first save attempt, then follow every change.
  const [submitted, setSubmitted] = useState(false)
  const [scopePlan, setScopePlan] = useState<RuleEditPlan | null>(null)
  const [pastPlan, setPastPlan] = useState<InstallmentEditPlan | null>(null)
  // The card a save was refused over: another tab deleted it.
  const [goneCardId, setGoneCardId] = useState<CardId | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  // The form stays clickable while it animates out: a second click must not save twice.
  const savedRef = useRef(false)
  const reportStaleWrite = useReportStaleWrite()

  const occurrence = occurrenceOf(target)
  const ruleMonth = occurrence?.month
  const result = useMemo(
    () => validateEntryForm(values, { categories, ruleMonth }),
    [values, categories, ruleMonth],
  )
  const errors: EntryFormErrors = submitted && !result.ok ? result.errors : {}
  const cardGone =
    values.type === 'expense' &&
    goneCardId !== null &&
    values.cardId === goneCardId &&
    !cards.some((card) => card.id === goneCardId)
  const conversion = conversionOf(target, values.repeat)
  // Editing a month of an installment plan edits the plan, which stays one.
  const editsPlan = target?.kind === 'expense' && target.row.source === 'installment'
  const split = paysInInstallments(values)

  // Where a rule starts: its own first month when one of its months is being
  // edited, the date's month otherwise. The hint names the rule's start; the
  // months "Termina" offers begin at the month the edit applies from.
  const dateMonth = values.date === null ? null : monthOfDate(values.date)
  const hintStart = occurrence?.recurrence.startMonth ?? dateMonth
  const endFrom = ruleMonth ?? dateMonth
  const horizon = effectiveHorizon(storedHorizon)
  const endOptions = useMemo(
    () => (endFrom === null ? [] : endMonthOptions(endFrom, horizon, values.endMonth)),
    [endFrom, horizon, values.endMonth],
  )

  /**
   * After a refused save, focus goes to the first field in error — the errors
   * render on this submit, so the lookup waits for the next frame.
   */
  function focusFirstInvalid() {
    requestAnimationFrame(() =>
      document.getElementById(formId)?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    )
  }

  /**
   * Runs the plan and closes the form, also when what it edits is gone. A
   * chosen card or category that is gone keeps the form open instead, with the
   * field in error: the rest of what was typed can still be saved.
   */
  function save(plan: SavePlan, scope?: EditScope) {
    try {
      runSavePlan(plan, scope)
    } catch (error) {
      if (error instanceof CardNotFoundError) {
        setGoneCardId(values.cardId)
        setDetailsOpen(true)
        return focusFirstInvalid()
      }
      // `validateEntryForm` reads the live categories, so it is already in error.
      if (error instanceof CategoryNotFoundError) return focusFirstInvalid()
      reportStaleWrite(error)
    }
    savedRef.current = true
    onSaved()
  }

  function update(changes: Partial<EntryFormValues>) {
    setValues((current) => ({ ...current, ...changes }))
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (savedRef.current) return
    setSubmitted(true)
    if (cardGone) setDetailsOpen(true)
    if (!result.ok || cardGone) return focusFirstInvalid()
    const plan = planSave(target, result.entry)
    if (plan === null) return onSaved()
    if (plan.action === 'editRule' && plan.scope === 'ask') return setScopePlan(plan)
    if (
      plan.action === 'updateInstallment' &&
      rewritesPastMonths(plan.installment, plan.changes, currentMonth())
    ) {
      return setPastPlan(plan)
    }
    save(plan)
  }

  function confirmPast() {
    if (pastPlan === null) return
    setPastPlan(null)
    save(pastPlan)
  }

  /** "12 × R$ 200,00 = R$ 2.400,00. Última em nov 2027." — once there is an amount and a date. */
  function installmentHint(): string | undefined {
    if (!split || values.amount.status !== 'valid' || values.date === null) return undefined
    const { cents } = values.amount
    const count = values.installmentCount
    const month = monthOfDate(values.date)
    // Editing from a later instalment: the plan starts where that month puts it.
    const start =
      target?.kind === 'expense' && target.row.source === 'installment'
        ? editedStartMonth(target.row.occurrence, month)
        : month
    return t('installmentHint', {
      count,
      amount: format.currency(cents),
      total: format.currency(installmentTotal(cents, count)),
      last: format.monthShort(lastInstallmentMonth(start, count)),
    })
  }
  const hint = installmentHint()

  function answerScope(scope: EditScope) {
    if (scopePlan === null) return
    setScopePlan(null)
    save(scopePlan, scope)
  }

  const typeOptions: SegmentedOption<CategoryType>[] = [
    { value: 'income', label: t('types.income'), icon: ArrowDownLeft, tone: 'income' },
    { value: 'expense', label: t('types.expense'), icon: ArrowUpRight },
    { value: 'savings', label: t('types.savings'), icon: PiggyBank, tone: 'primary' },
  ]
  const repeatOptions: SegmentedOption<RepeatValue>[] = [
    { value: 'once', label: t('repeat.once') },
    { value: 'monthly', label: t('repeat.monthly'), icon: Repeat },
  ]

  function amountError(code: EntryFormErrors['amount']): string | undefined {
    if (code === 'required') return t('errors.amountRequired')
    if (code === 'unreadable') {
      return t('errors.amountUnreadable', { example: format.amountInput(EXAMPLE_AMOUNT_CENTS) })
    }
    if (code === 'negative') return t('errors.amountNegative')
    return undefined
  }

  function dateError(code: EntryFormErrors['date']): string | undefined {
    if (code === 'required') return t('errors.dateRequired')
    if (code === 'outsideMonth' && ruleMonth !== undefined) {
      return t('errors.dateOutsideMonth', { month: format.monthName(ruleMonth) })
    }
    return undefined
  }

  function endHint(): string | undefined {
    if (values.date === null || hintStart === null) return undefined
    const day = dayOfMonth(values.date)
    const start = format.monthShort(hintStart)
    if (values.endMonth === null) return t('hintOpen', { day, start })
    return t('hintClosed', {
      day,
      start,
      end: format.monthShort(values.endMonth),
      count: Math.max(monthsCovered(hintStart, values.endMonth), 0),
    })
  }

  function conversionText(): string {
    if (conversion === 'toRule') {
      if (values.date === null) return ''
      return t('toRule', {
        day: dayOfMonth(values.date),
        start: format.monthShort(monthOfDate(values.date)),
      })
    }
    if (occurrence === undefined) return ''
    const { recurrence, month: at, template } = occurrence
    const monthName = format.monthName(at)
    // A rule that ends this month has no "from January on" to lose.
    const single =
      recurrence.endMonth === at
        ? t('toEntryLast', { name: template.name, month: monthName })
        : t('toEntry', {
            name: template.name,
            month: monthName,
            next: format.monthName(nextMonth(at)),
          })
    // At the rule's first month there are no months before to reassure about.
    return at === recurrence.startMonth
      ? single
      : `${single} ${t('monthsBefore', { month: monthName })}`
  }

  return (
    <form id={formId} noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
      {/* An existing entry keeps its kind: the edit form in the card 147
          canvas draws no type control. */}
      {target === undefined ? (
        <SegmentedControl
          options={typeOptions}
          value={values.type}
          // A category belongs to one type: switching segment drops the choice.
          onChange={(type) => update({ type, categoryId: null })}
          label={t('typeLabel')}
          data-testid="entry-type"
        />
      ) : null}

      {/* Parcelado relabels the amount as one instalment's and sums the plan
          under it, as frame 5 draws it. */}
      <div className="flex flex-col gap-2">
        <AmountField
          label={split ? t('amountInstallmentLabel') : t('amountLabel')}
          value={values.amount.status === 'valid' ? values.amount.cents : null}
          onChange={(amount) => update({ amount })}
          error={amountError(errors.amount)}
          testId="entry-amount"
        />
        {hint !== undefined && errors.amount === undefined ? (
          <p
            data-testid="entry-installment-hint"
            className="m-0 text-caption text-foreground-muted"
          >
            {hint}
          </p>
        ) : null}
      </div>

      {/* Side by side in the modal; stacked in the sheet, as the phone draws
          Categoria at full width. */}
      <div className="grid gap-4 wide:grid-cols-2 wide:gap-3">
        <CategorySelect
          label={t('categoryLabel')}
          categories={categories}
          type={values.type}
          value={values.categoryId}
          onChange={(categoryId) => update({ categoryId })}
          error={errors.categoryId ? t('errors.categoryRequired') : undefined}
        />
        <DatePicker
          label={t('dateLabel')}
          value={values.date}
          onChange={(date) => update({ date })}
          error={dateError(errors.date)}
        />
      </div>

      <Input
        label={t('nameLabel')}
        placeholder={t('namePlaceholder')}
        data-testid="entry-name"
        value={values.name}
        onChange={(event) => update({ name: event.target.value })}
        invalid={errors.name !== undefined}
        hint={errors.name ? t('errors.nameRequired') : undefined}
      />

      {/* Savings never repeat ("Recurring savings are out of v1"), and a plan
          stays a plan: converting one to a rule is not offered. */}
      {values.type === 'savings' || editsPlan ? null : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            {/* The group is named by its aria-label; this is the same word, drawn. */}
            <span aria-hidden className="text-body font-medium text-foreground">
              {t('repeatLabel')}
            </span>
            <SegmentedControl
              options={repeatOptions}
              value={values.repeat}
              onChange={(repeat) => update({ repeat })}
              label={t('repeatLabel')}
              data-testid="entry-repeat"
            />
          </div>

          {values.repeat === 'monthly' ? (
            <EndSelect
              value={values.endMonth}
              options={endOptions}
              onChange={(endMonth) => update({ endMonth })}
              hint={endHint()}
              error={
                errors.endMonth && endFrom !== null
                  ? t('errors.endBeforeStart', { start: format.monthShort(endFrom) })
                  : undefined
              }
            />
          ) : null}
        </div>
      )}

      {conversion !== null ? (
        <p
          data-testid="entry-conversion"
          className="flex items-start gap-2 text-caption text-foreground-muted"
        >
          <Info aria-hidden className="mt-0.5 size-icon-xs shrink-0" />
          <span>{conversionText()}</span>
        </p>
      ) : null}

      <EntryDetails
        type={values.type}
        repeat={values.repeat}
        cards={cards}
        cardId={values.cardId}
        description={values.description}
        payment={values.payment}
        installmentCount={values.installmentCount}
        plan={editsPlan}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        cardError={cardGone ? t('details.cardGone') : undefined}
        onCardChange={(cardId) => update({ cardId })}
        onDescriptionChange={(description) => update({ description })}
        onPaymentChange={(payment) => update({ payment })}
        onInstallmentCountChange={(installmentCount) => update({ installmentCount })}
      />

      {scopePlan !== null && occurrence !== undefined ? (
        <EditScopeDialog
          plan={scopePlan}
          occurrence={occurrence}
          onCancel={() => setScopePlan(null)}
          onAnswer={answerScope}
        />
      ) : null}

      {pastPlan !== null ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setPastPlan(null)
          }}
          icon={CreditCard}
          tone="primary"
          title={t('installmentPast.title', { count: pastPlan.installment.totalInstallments })}
          message={t('installmentPast.message')}
          cancel={{ placement: 'footer', label: t('cancel') }}
          data-testid="entry-installment-past"
        >
          <ConfirmAction data-testid="entry-installment-past-save" onClick={confirmPast}>
            {t('save')}
          </ConfirmAction>
        </ConfirmDialog>
      ) : null}
    </form>
  )
}

type EndSelectProps = {
  value: Month | null
  options: readonly Month[]
  onChange: (value: Month | null) => void
  hint?: string
  error?: string
}

/**
 * "Termina": "Não termina" or a month. The trigger is the card 147 canvas's —
 * a calendar tile, the label, a chevron — and the list is `CategorySelect`'s.
 */
function EndSelect({ value, options, onChange, hint, error }: EndSelectProps) {
  const t = useTranslations('entryForm')
  const format = useFormatters()
  const triggerId = useId()
  const hintId = `${triggerId}-hint`
  const text = error ?? hint

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={triggerId}>
        {t('endLabel')}
      </label>
      <SelectPrimitive.Root
        value={value ?? NO_END}
        onValueChange={(next) => onChange(next === NO_END ? null : (next as Month))}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          data-testid="entry-end"
          aria-invalid={error !== undefined || undefined}
          aria-describedby={text !== undefined ? hintId : undefined}
          className={cn(
            'relative flex touch-area items-center gap-2.5 rounded-md border bg-surface px-2.5 py-1.5 text-left transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
            error !== undefined ? 'border-danger' : 'border-input hover:border-border-strong',
          )}
        >
          <span
            aria-hidden
            className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface-muted"
          >
            <Calendar className="size-icon-xs text-foreground-muted" />
          </span>
          <span className="min-w-0 flex-1 truncate text-body text-foreground">
            <SelectPrimitive.Value>
              {value === null ? t('endNever') : t('endIn', { month: format.monthShort(value) })}
            </SelectPrimitive.Value>
          </span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown aria-hidden className="size-icon-sm shrink-0 text-foreground-muted" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={8}
            className="z-50 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-border bg-surface shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
          >
            <SelectPrimitive.Viewport className="p-1">
              {[NO_END, ...options].map((option) => (
                <SelectPrimitive.Item
                  key={option}
                  value={option}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                >
                  <SelectPrimitive.ItemText>
                    {option === NO_END ? t('endNever') : format.monthShort(option as Month)}
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="ml-auto">
                    <Check aria-hidden className="size-icon-sm text-primary-text" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
      {text !== undefined ? (
        <span
          id={hintId}
          role={error !== undefined ? 'alert' : undefined}
          className={
            error !== undefined ? 'text-body text-danger' : 'text-caption text-foreground-muted'
          }
        >
          {text}
        </span>
      ) : null}
    </div>
  )
}

type EditScopeDialogProps = {
  plan: RuleEditPlan
  occurrence: RecurrenceOccurrence
  onCancel: () => void
  onAnswer: (scope: EditScope) => void
}

/** "Salvar a mudança em “Aluguel”?" — the card 147 canvas's "Escopo", on edit. */
function EditScopeDialog({ plan, occurrence, onCancel, onAnswer }: EditScopeDialogProps) {
  const t = useTranslations('entryScope')
  const format = useFormatters()
  const before = occurrence.template.amount
  const after = plan.edits?.amount ?? before
  // "De X para Y." only when the amount is what changed.
  const amountLine =
    after === before
      ? ''
      : `${t('amountChange', { from: format.currency(before), to: format.currency(after) })} `

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      icon={Repeat}
      tone="primary"
      title={t('editTitle', { name: occurrence.template.name })}
      message={`${amountLine}${t('monthsBefore', { month: format.monthName(plan.month) })}`}
      cancel={{ placement: 'corner', label: t('cancel') }}
      data-testid="entry-scope"
    >
      <ConfirmAction variant="outline" onClick={() => onAnswer('month')}>
        {t('onlyMonth', { month: format.monthName(plan.month) })}
      </ConfirmAction>
      <ConfirmAction onClick={() => onAnswer('onwards')}>
        {t('onwards', { month: format.monthName(plan.month, { sentenceStart: true }) })}
      </ConfirmAction>
    </ConfirmDialog>
  )
}
