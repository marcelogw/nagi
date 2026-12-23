import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { MapPin, Percent, PiggyBank } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { AmountField } from '@/components/forms/AmountField'
import { Input } from '@/components/forms/Input'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { Button } from '@/components/ui/button'
import {
  contributionChips,
  contributionPlaces,
  contributionValuesOf,
  validateContribution,
  type ContributionErrors,
  type ContributionValues,
} from '@/domain/contribution'
import { today } from '@/domain/date'
import type { Goal, SavingsEntry } from '@/domain/entities'
import { requireGoal } from '@/domain/goals'
import type { GoalView } from '@/domain/goal-list'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useToastStore } from '@/stores/toast-store'
import { GoalTile } from './GoalTile'

/** The example amount the "unreadable" message shows, in the reader's shape: 1.500,00. */
const EXAMPLE_AMOUNT_CENTS = 150000

type ContributionDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  goal: Goal | undefined
  /** The goal as the screen shows it — what is saved, the target, what is missing. */
  view: GoalView | undefined
  /** Every savings entry — the places this goal already used come from them. */
  entries: readonly SavingsEntry[]
  /** Where focus goes on close when the button that opened the form is gone. */
  fallbackFocus?: () => HTMLElement | null
}

/**
 * "Guardar para “{name}”" (`metas.card.html`, `openAporte`): how much, the
 * quick amounts, where the money is left and, optionally, its return. Saves
 * a confirmed savings entry for the goal, dated today, and confirms it with
 * the mockup's toast. A sheet below the breakpoint and the modal from it up,
 * as every form here is.
 */
export function ContributionDialog({
  open,
  onOpenChange,
  goal,
  view,
  entries,
  fallbackFocus,
}: ContributionDialogProps) {
  const t = useTranslations('goals.contribution')
  const format = useFormatters()
  const formId = useId()
  const amountRef = useRef<HTMLInputElement>(null)

  const name = goal?.name ?? ''
  const save = (
    <>
      <PiggyBank aria-hidden className="size-icon-sm" />
      {t('save')}
    </>
  )

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('title', { name })}
      description={t('description')}
      subtitle={
        view ? (
          <span className="numeric text-caption text-foreground-muted">
            {t('progress', {
              saved: format.currency(view.saved),
              target: format.currency(goal?.targetAmount ?? 0),
              remaining: format.currency(view.remaining),
            })}
          </span>
        ) : undefined
      }
      leading={goal ? <GoalTile icon={goal.icon} done={false} /> : undefined}
      initialFocus={amountRef}
      fallbackFocus={fallbackFocus}
      data-testid="contribution-form"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="lg"
            data-testid="contribution-cancel"
            onClick={() => onOpenChange(false)}
          >
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} size="lg" data-testid="contribution-save">
            {save}
          </Button>
        </>
      }
      compactFooter={
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          data-testid="contribution-save-compact"
        >
          {save}
        </Button>
      }
    >
      {goal && view ? (
        <ContributionForm
          formId={formId}
          goal={goal}
          remaining={view.remaining}
          entries={entries}
          amountRef={amountRef}
          onSaved={() => onOpenChange(false)}
        />
      ) : null}
    </ModalSheet>
  )
}

type ContributionFormProps = {
  formId: string
  goal: Goal
  remaining: GoalView['remaining']
  entries: readonly SavingsEntry[]
  amountRef: React.RefObject<HTMLInputElement | null>
  onSaved: () => void
}

function ContributionForm({
  formId,
  goal,
  remaining,
  entries,
  amountRef,
  onSaved,
}: ContributionFormProps) {
  const t = useTranslations('goals.contribution')
  const format = useFormatters()
  const placesId = useId()
  const locationId = useId()
  const yieldId = useId()
  const categories = useCatalogStore((state) => state.categories)
  const createSavingsEntry = useLedgerStore((state) => state.createSavingsEntry)
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()

  // Read once, as the form opens: the entry this save adds must not move the prefill.
  const [values, setValues] = useState<ContributionValues>(() =>
    contributionValuesOf(goal, entries, today()),
  )
  const [places] = useState(() => contributionPlaces(goal, entries))
  const chips = useMemo(() => contributionChips(remaining), [remaining])
  // Errors show after the first save attempt, then follow every change.
  const [submitted, setSubmitted] = useState(false)
  const result = useMemo(
    () => validateContribution(values, goal, categories, today()),
    [values, goal, categories],
  )
  const errors: ContributionErrors = submitted && !result.ok ? result.errors : {}

  function update(changes: Partial<ContributionValues>) {
    setValues((current) => ({ ...current, ...changes }))
  }

  // The sheet stays clickable while it animates out: a second click must not save twice.
  const savedRef = useRef(false)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (savedRef.current) return
    setSubmitted(true)
    if (!result.ok) {
      amountRef.current?.focus()
      return
    }
    // The date is read again at save time: a form left open past midnight saves today.
    const saved = validateContribution(values, goal, categories, today())
    if (!saved.ok) return
    savedRef.current = true
    try {
      // The store only refuses a goal no other entry names, and another tab's
      // deletion reaches the goals and the entries one after the other.
      requireGoal(usePlanningStore.getState().goals, goal.id)
      createSavingsEntry(saved.draft)
    } catch (error) {
      reportStaleWrite(error)
      return onSaved()
    }
    const amount = format.currency(saved.draft.amount)
    showToast({
      message: saved.draft.location
        ? t('toastWithLocation', { amount, name: goal.name, location: saved.draft.location })
        : t('toast', { amount, name: goal.name }),
      icon: PiggyBank,
    })
    onSaved()
  }

  function amountError(): string | undefined {
    if (errors.amount === 'required') return t('errors.amountRequired')
    if (errors.amount === 'unreadable') {
      return t('errors.amountUnreadable', { example: format.amountInput(EXAMPLE_AMOUNT_CENTS) })
    }
    if (errors.amount === 'notPositive') return t('errors.amountNotPositive')
    return undefined
  }

  return (
    <form id={formId} noValidate className="flex flex-col gap-3.5" onSubmit={handleSubmit}>
      <AmountField
        ref={amountRef}
        label={t('amountLabel')}
        value={values.amount.status === 'valid' ? values.amount.cents : null}
        onChange={(amount) => update({ amount })}
        error={amountError()}
        testId="contribution-amount"
      />

      {chips.length > 0 ? (
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-3" data-testid="contribution-chips">
          {chips.map((chip) => (
            <Button
              key={chip.amount}
              type="button"
              variant="outline"
              size="sm"
              className="numeric rounded-full font-semibold"
              data-testid={chip.completes ? 'contribution-complete' : undefined}
              onClick={() => {
                update({ amount: { status: 'valid', cents: chip.amount } })
                amountRef.current?.focus()
              }}
            >
              {chip.completes
                ? t('complete', { amount: format.currency(chip.amount) })
                : format.currency(chip.amount)}
            </Button>
          ))}
        </div>
      ) : null}

      <div aria-hidden className="my-0.5 h-px bg-border" />

      <div className="flex flex-col gap-2">
        <FieldLabel
          htmlFor={locationId}
          icon={<MapPin aria-hidden className="size-icon-xs text-foreground-subtle" />}
          label={t('locationLabel')}
          note={t('locationNote')}
        />
        <Input
          id={locationId}
          list={placesId}
          data-testid="contribution-location"
          placeholder={t('locationPlaceholder')}
          autoComplete="off"
          value={values.location}
          onChange={(event) => update({ location: event.target.value })}
        />
        <datalist id={placesId}>
          {places.map((place) => (
            <option key={place} value={place} />
          ))}
        </datalist>
      </div>

      <div className="flex flex-col gap-2">
        <FieldLabel
          htmlFor={yieldId}
          icon={<Percent aria-hidden className="size-icon-xs text-foreground-subtle" />}
          label={t('yieldLabel')}
          note={t('yieldNote')}
        />
        <Input
          id={yieldId}
          data-testid="contribution-yield"
          placeholder={t('yieldPlaceholder')}
          autoComplete="off"
          value={values.yieldRate}
          onChange={(event) => update({ yieldRate: event.target.value })}
        />
      </div>
    </form>
  )
}

type FieldLabelProps = {
  htmlFor: string
  icon: ReactNode
  label: string
  note: string
}

/** "Local — onde o dinheiro vai ficar": the icon, the label, and its note in a lighter weight. */
function FieldLabel({ htmlFor, icon, label, note }: FieldLabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className="flex items-center gap-1.5 text-body font-medium text-foreground"
    >
      {icon}
      {label}
      <span className="font-regular text-foreground-muted">{note}</span>
    </label>
  )
}
