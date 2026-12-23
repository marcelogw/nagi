import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, CheckCircle2, ChevronDown } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { AmountField } from '@/components/forms/AmountField'
import { Input } from '@/components/forms/Input'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { IconPicker } from '@/components/pickers/IconPicker'
import { Button } from '@/components/ui/button'
import { changedFields } from '@/domain/changes'
import type { Goal } from '@/domain/entities'
import {
  deadlineMonthChoices,
  GOAL_DEFAULT_COLOR,
  GOAL_DEFAULT_ICON,
  goalFormValuesOf,
  validateGoalForm,
  type GoalFormErrors,
  type GoalFormValues,
} from '@/domain/goal-form'
import { currentMonth, type Month } from '@/domain/month'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { usePlanningStore } from '@/stores/planning-store'
import { useToastStore } from '@/stores/toast-store'
import { GoalTile } from './GoalTile'
import { GOAL_ICON_CHOICES } from './goalIcons'

/** The example amount the "unreadable" message shows, in the reader's shape: 1.500,00. */
const EXAMPLE_AMOUNT_CENTS = 150000

/** Where focus lands when the form opens: the name, or — from "Change deadline" — the deadline. */
export type GoalFormFocus = 'name' | 'deadline'

type GoalFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The goal being edited. Absent: a new goal. */
  goal?: Goal
  focus?: GoalFormFocus
  /** Where focus goes on close when the button that opened the form is gone. */
  fallbackFocus?: () => HTMLElement | null
}

/**
 * "Nova meta" and "Editar meta" (`metas.card.html`, `openModal`): the name,
 * the target, an optional deadline — a month and a year, or "Sem prazo" —
 * and the icon, which the header's tile follows as it is picked. A bottom
 * sheet below the breakpoint and the drawn 456px modal from it up, as every
 * form here is.
 *
 * What is valid is `validateGoalForm`: errors show after the first save
 * attempt, as the entry form's do, rather than the mockup's disabled save,
 * which says nothing about why. A save closes the form and confirms it with
 * a toast, as the mockup does.
 */
export function GoalFormDialog({
  open,
  onOpenChange,
  goal,
  focus = 'name',
  fallbackFocus,
}: GoalFormDialogProps) {
  const t = useTranslations('goals.form')
  const formId = useId()
  // Read by the header tile and written by the form, so it lives here.
  const [icon, setIcon] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const deadlineRef = useRef<HTMLButtonElement>(null)

  // Reset as the form opens, not as it closes: the tile keeps the picked
  // icon through the exit animation.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setIcon(null)
  }

  function handleOpenChange(next: boolean) {
    onOpenChange(next)
  }

  return (
    <ModalSheet
      open={open}
      onOpenChange={handleOpenChange}
      title={goal === undefined ? t('createTitle') : t('editTitle')}
      description={t('description')}
      leading={<GoalTile icon={icon ?? goal?.icon ?? GOAL_DEFAULT_ICON} done={false} />}
      initialFocus={focus === 'deadline' ? deadlineRef : nameRef}
      fallbackFocus={fallbackFocus}
      data-testid="goal-form"
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="lg"
            data-testid="goal-form-cancel"
            onClick={() => handleOpenChange(false)}
          >
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} size="lg" data-testid="goal-form-save">
            <Check aria-hidden className="size-icon-sm" />
            {goal === undefined ? t('create') : t('save')}
          </Button>
        </>
      }
      compactFooter={
        <Button
          type="submit"
          form={formId}
          size="lg"
          className="w-full"
          data-testid="goal-form-save-compact"
        >
          <Check aria-hidden className="size-icon-sm" />
          {goal === undefined ? t('create') : t('save')}
        </Button>
      }
    >
      {/* Mounts on open and unmounts on close, so the form starts from `goal` every time. */}
      <GoalForm
        formId={formId}
        goal={goal}
        nameRef={nameRef}
        deadlineRef={deadlineRef}
        onIconChange={setIcon}
        onSaved={() => handleOpenChange(false)}
      />
    </ModalSheet>
  )
}

type GoalFormProps = {
  formId: string
  goal: Goal | undefined
  nameRef: React.RefObject<HTMLInputElement | null>
  deadlineRef: React.RefObject<HTMLButtonElement | null>
  onIconChange: (icon: string) => void
  onSaved: () => void
}

function GoalForm({ formId, goal, nameRef, deadlineRef, onIconChange, onSaved }: GoalFormProps) {
  const t = useTranslations('goals.form')
  const format = useFormatters()
  const createGoal = usePlanningStore((state) => state.createGoal)
  const updateGoal = usePlanningStore((state) => state.updateGoal)
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()
  const month = currentMonth()

  const [values, setValues] = useState<GoalFormValues>(() => goalFormValuesOf(goal, month))
  // Errors show after the first save attempt, then follow every change.
  const [submitted, setSubmitted] = useState(false)
  const result = useMemo(() => validateGoalForm(values, month, goal), [values, month, goal])
  const errors: GoalFormErrors = submitted && !result.ok ? result.errors : {}
  const monthChoices = useMemo(() => deadlineMonthChoices(values), [values])

  function update(changes: Partial<GoalFormValues>) {
    setValues((current) => ({ ...current, ...changes }))
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitted(true)
    if (!result.ok) {
      const form = event.currentTarget
      // The errors render on this submit, so the lookup waits for the next frame.
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    if (goal === undefined) {
      createGoal({ ...result.draft, color: GOAL_DEFAULT_COLOR })
      showToast({ message: t('toast.created'), icon: CheckCircle2 })
    } else {
      const { name, icon, targetAmount, deadline } = goal
      const changes = changedFields({ name, icon, targetAmount, deadline }, result.draft)
      try {
        updateGoal(goal.id, changes)
        showToast({ message: t('toast.updated'), icon: CheckCircle2 })
      } catch (error) {
        reportStaleWrite(error)
      }
    }
    onSaved()
  }

  function targetError(): string | undefined {
    if (errors.target === 'required') return t('errors.targetRequired')
    if (errors.target === 'unreadable') {
      return t('errors.targetUnreadable', { example: format.amountInput(EXAMPLE_AMOUNT_CENTS) })
    }
    if (errors.target === 'notPositive') return t('errors.targetNotPositive')
    return undefined
  }

  function deadlineError(): string | undefined {
    if (errors.deadline === 'yearUnreadable') return t('errors.yearUnreadable')
    if (errors.deadline === 'past') {
      return t('errors.deadlinePast', { month: format.monthShort(month) })
    }
    return undefined
  }

  return (
    <form id={formId} noValidate className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <Input
        ref={nameRef}
        label={t('nameLabel')}
        placeholder={t('namePlaceholder')}
        data-testid="goal-name"
        value={values.name}
        onChange={(event) => update({ name: event.target.value })}
        invalid={errors.name !== undefined}
        hint={errors.name ? t('errors.nameRequired') : undefined}
      />

      {/* Side by side in the modal, as drawn; stacked in the sheet. */}
      <div className="grid gap-4 wide:grid-cols-2 wide:gap-3">
        <AmountField
          label={t('targetLabel')}
          value={values.target.status === 'valid' ? values.target.cents : null}
          onChange={(target) => update({ target })}
          error={targetError()}
          testId="goal-target"
        />
        <DeadlineField
          values={values}
          choices={monthChoices}
          error={deadlineError()}
          triggerRef={deadlineRef}
          onChange={update}
        />
      </div>

      <div className="flex flex-col gap-2">
        <span aria-hidden className="text-body font-medium text-foreground">
          {t('iconLabel')}
        </span>
        <IconPicker
          iconNames={GOAL_ICON_CHOICES}
          value={values.icon}
          onChange={(icon) => {
            update({ icon })
            onIconChange(icon)
          }}
          label={t('iconLabel')}
          columns={10}
          searchable={false}
        />
      </div>
    </form>
  )
}

type DeadlineFieldProps = {
  values: GoalFormValues
  choices: readonly Month[]
  error: string | undefined
  triggerRef: React.RefObject<HTMLButtonElement | null>
  onChange: (changes: Partial<GoalFormValues>) => void
}

/**
 * "Prazo": the label with "Sem prazo" beside it, then a month select and a
 * year field, both disabled while "Sem prazo" is ticked. The select's list
 * is `CategorySelect`'s, as the entry form's "Termina" is.
 */
function DeadlineField({ values, choices, error, triggerRef, onChange }: DeadlineFieldProps) {
  const t = useTranslations('goals.form')
  const format = useFormatters()
  const errorId = useId()
  const off = !values.hasDeadline
  const invalid = error !== undefined || undefined

  return (
    // The checkbox's tap area reaches below its line: the fields make room for it.
    <div className="flex flex-col gap-2 pointer-coarse:gap-4.5">
      <div className="flex items-center justify-between gap-2">
        <span aria-hidden className="text-body font-medium text-foreground">
          {t('deadlineLabel')}
        </span>
        <label className="relative inline-flex cursor-pointer touch-area items-center gap-1.5 text-caption font-medium text-foreground-muted">
          <input
            type="checkbox"
            data-testid="goal-no-deadline"
            className="cursor-pointer accent-primary"
            checked={off}
            onChange={(event) => onChange({ hasDeadline: !event.target.checked })}
          />
          {t('noDeadline')}
        </label>
      </div>

      <div className={cn('flex gap-2', off && 'opacity-45')}>
        <SelectPrimitive.Root
          value={values.deadlineMonth}
          disabled={off}
          onValueChange={(next) => onChange({ deadlineMonth: next as Month })}
        >
          <SelectPrimitive.Trigger
            ref={triggerRef}
            aria-label={t('deadlineMonth')}
            aria-invalid={invalid}
            aria-describedby={error !== undefined ? errorId : undefined}
            data-testid="goal-deadline-month"
            className={cn(
              'relative flex touch-area min-w-0 flex-1 items-center gap-2 rounded-md border bg-surface px-3 py-2 text-left transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed motion-reduce:transition-none',
              error !== undefined ? 'border-danger' : 'border-input hover:border-border-strong',
            )}
          >
            <span className="min-w-0 flex-1 truncate text-body text-foreground">
              <SelectPrimitive.Value>
                {format.monthAbbr(values.deadlineMonth)}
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
                {choices.map((choice) => (
                  <SelectPrimitive.Item
                    key={choice}
                    value={choice}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                  >
                    <SelectPrimitive.ItemText>{format.monthAbbr(choice)}</SelectPrimitive.ItemText>
                    <SelectPrimitive.ItemIndicator className="ml-auto">
                      <Check aria-hidden className="size-icon-sm text-primary-text" />
                    </SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                ))}
              </SelectPrimitive.Viewport>
            </SelectPrimitive.Content>
          </SelectPrimitive.Portal>
        </SelectPrimitive.Root>

        <div className="w-20 shrink-0">
          <Input
            aria-label={t('deadlineYear')}
            data-testid="goal-deadline-year"
            className="numeric"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            disabled={off}
            value={values.deadlineYear}
            onChange={(event) => onChange({ deadlineYear: event.target.value })}
            invalid={error !== undefined}
            aria-describedby={error !== undefined ? errorId : undefined}
          />
        </div>
      </div>

      {error !== undefined ? (
        <span id={errorId} role="alert" className="text-body text-danger">
          {error}
        </span>
      ) : null}
    </div>
  )
}
