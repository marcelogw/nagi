import { CalendarX, CircleAlert, Trash, Trash2 } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { ConfirmAction, ConfirmDialog } from '@/components/overlays/ConfirmDialog'
import type { EditTarget } from '@/domain/entry-form'
import { NotFoundError } from '@/domain/errors'
import type { RecurrenceException } from '@/domain/entities'
import { requireRule } from '@/domain/ledger'
import type { Month } from '@/domain/month'
import {
  covers,
  MonthOutsideRecurrenceError,
  producesRowIn,
  type RecurrenceOccurrence,
} from '@/domain/recurrence'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useToastStore } from '@/stores/toast-store'

type DeleteEntryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The month on screen — for a rule's row, the month the deletion is about. */
  month: Month
  /** The row being deleted, as `EntryFormDialog` takes it. */
  target: EditTarget
  /** Takes the focus once the row is gone. */
  fallbackFocus?: (() => HTMLElement | null) | undefined
}

/**
 * Deleting a row of the monthly view — the entry point for the rows' delete
 * action. Takes the same `target` and `month` as `EntryFormDialog`.
 *
 * ```tsx
 * <DeleteEntryDialog open={open} onOpenChange={setOpen} month={month}
 *   target={{ kind: 'expense', row }} />
 * ```
 *
 * A single entry (income, expense or savings) asks "Excluir lançamento?" and
 * is gone (`overlays.card.html`). A rule's month asks the scope question (the
 * card 147 canvas, "Escopo"): "Só <mês>" skips the month and shows a toast
 * whose Desfazer puts back whatever the month held before; "<mês> em diante"
 * ends the rule before the month — "Excluir todos" at its first month, where
 * that deletes the rule. A month of an installment plan asks the same
 * "Excluir lançamento?" and deletes the whole plan — every month, as an edit
 * of one changes every month.
 */
export function DeleteEntryDialog({
  open,
  onOpenChange,
  month,
  target,
  fallbackFocus,
}: DeleteEntryDialogProps) {
  if (target.kind !== 'savings' && target.row.source === 'rule') {
    return (
      <DeleteRuleMonthDialog
        open={open}
        onOpenChange={onOpenChange}
        occurrence={target.row.occurrence}
        fallbackFocus={fallbackFocus}
      />
    )
  }
  return (
    <DeleteSingleDialog
      open={open}
      onOpenChange={onOpenChange}
      month={month}
      target={target}
      fallbackFocus={fallbackFocus}
    />
  )
}

function DeleteSingleDialog({ open, onOpenChange, target, fallbackFocus }: DeleteEntryDialogProps) {
  const t = useTranslations('entryDelete')
  const reportStaleWrite = useReportStaleWrite()
  const format = useFormatters()
  if (target.kind === 'expense' && target.row.source === 'installment') {
    const plan = target.row.occurrence.installment
    return (
      <ConfirmDialog
        open={open}
        onOpenChange={onOpenChange}
        fallbackFocus={fallbackFocus}
        icon={Trash2}
        tone="danger"
        title={t('title')}
        message={t('installmentMessage', { name: plan.name, count: plan.totalInstallments })}
        cancel={{ placement: 'footer', label: t('cancel') }}
        data-testid="entry-delete"
      >
        <ConfirmAction
          variant="destructive"
          data-testid="entry-delete-confirm"
          onClick={() => {
            try {
              usePlanningStore.getState().deleteInstallment(plan.id)
            } catch (error) {
              reportStaleWrite(error)
            }
          }}
        >
          {t('confirm')}
        </ConfirmAction>
      </ConfirmDialog>
    )
  }
  const entry =
    target.kind === 'savings'
      ? target.entry
      : target.row.source === 'entry'
        ? target.row.entry
        : null
  if (entry === null) return null

  function remove() {
    const ledger = useLedgerStore.getState()
    try {
      if (target.kind === 'savings') ledger.deleteSavingsEntry(target.entry.month, target.entry.id)
      else if (entry !== null) ledger.deleteEntry(target.kind, entry.month, entry.id)
    } catch (error) {
      reportStaleWrite(error)
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      fallbackFocus={fallbackFocus}
      icon={Trash2}
      tone="danger"
      title={t('title')}
      message={t('message', { name: entry.name, amount: format.currency(entry.amount) })}
      cancel={{ placement: 'footer', label: t('cancel') }}
      data-testid="entry-delete"
    >
      <ConfirmAction variant="destructive" data-testid="entry-delete-confirm" onClick={remove}>
        {t('confirm')}
      </ConfirmAction>
    </ConfirmDialog>
  )
}

type DeleteRuleMonthDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  occurrence: RecurrenceOccurrence
  fallbackFocus?: (() => HTMLElement | null) | undefined
}

function DeleteRuleMonthDialog({
  open,
  onOpenChange,
  occurrence,
  fallbackFocus,
}: DeleteRuleMonthDialogProps) {
  const t = useTranslations('entryScope')
  const format = useFormatters()
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()
  const { recurrence: rule, month, template } = occurrence
  const atStart = month === rule.startMonth
  const monthName = format.monthName(month)

  function skip() {
    let previous: RecurrenceException | undefined
    try {
      const ledger = useLedgerStore.getState()
      // Skipped in another tab already: the undo would put that skip back.
      if (!producesRowIn(requireRule(ledger.recurrences, rule.id), month)) {
        throw new MonthOutsideRecurrenceError(month)
      }
      previous = ledger.setRuleException(rule.id, month, { skip: true })
    } catch (error) {
      return reportStaleWrite(error)
    }
    showToast({
      icon: CalendarX,
      message: t('skipped', { name: template.name, month: monthName }),
      description: t('skippedDescription'),
      action: {
        label: t('undo'),
        run: () => {
          // While the toast was up the rule may have been deleted or cut short,
          // or the month brought back: then there is nothing to put back, and
          // the undo is a no-op. A card or category its override named may have
          // been deleted: the month stays skipped, and a toast says why.
          const ledger = useLedgerStore.getState()
          const current = ledger.recurrences.find((candidate) => candidate.id === rule.id)
          if (current === undefined || !covers(current, month)) return
          if (producesRowIn(current, month)) return
          try {
            ledger.setRuleException(rule.id, month, previous ?? null)
          } catch (error) {
            if (!(error instanceof NotFoundError)) throw error
            showToast({
              icon: CircleAlert,
              message: t('undoRefused', { name: template.name, month: monthName }),
              description: t('undoRefusedDescription'),
            })
          }
        },
      },
    })
  }

  function deleteOnwards() {
    try {
      useLedgerStore.getState().deleteRuleFrom(rule.id, month)
    } catch (error) {
      reportStaleWrite(error)
    }
  }

  const since = t('deleteMessage', { start: format.monthShort(rule.startMonth) })

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      fallbackFocus={fallbackFocus}
      icon={Trash}
      tone="danger"
      title={t('deleteTitle', { name: template.name })}
      message={atStart ? since : `${since} ${t('monthsBefore', { month: monthName })}`}
      cancel={{ placement: 'corner', label: t('cancel') }}
      data-testid="entry-delete-scope"
    >
      <ConfirmAction variant="outline" data-testid="entry-delete-month" onClick={skip}>
        {t('onlyMonth', { month: monthName })}
      </ConfirmAction>
      <ConfirmAction
        variant="destructive"
        data-testid="entry-delete-onwards"
        onClick={deleteOnwards}
      >
        {atStart
          ? t('deleteAll')
          : t('onwards', { month: format.monthName(month, { sentenceStart: true }) })}
      </ConfirmAction>
    </ConfirmDialog>
  )
}
