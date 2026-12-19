import { CalendarX, Pencil } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import type { Recurrence } from '@/domain/entities'
import type { LedgerEntry, MonthRow } from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import { differingMonths, type DifferingMonth } from '@/domain/monthly-view'
import { useFormatters } from '@/i18n/formatters'
import { useLedgerStore } from '@/stores/ledger-store'

type EntryInfoDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The row whose details are shown. */
  row: MonthRow<LedgerEntry> | null
  /** The category's icon, `size-icon-md`, for the tile before the title. */
  icon: ReactNode
}

/**
 * An entry's info panel — a Modal from the breakpoint up, a bottom Sheet below
 * it (`docs/decisions.md`, "The info panel is a Modal, opened by a third
 * trailing action"), drawn for a rule in the #147 canvas, frame 4
 * ("Exceções"): the category tile and name, then Valor · Repete · Desde ·
 * Termina, then "Meses diferentes" — each month that differs from the rule,
 * with "Restaurar", which removes that month's exception.
 *
 * The rule is read live from the store, so a restored month leaves the list
 * at once. Valor is the rule's own amount, as the canvas draws it beside an
 * override that differs.
 *
 * A single entry's panel, and an installment plan's month's (Valor is one
 * instalment), shows only what that frame defines for any entry —
 * the tile, the name and Valor. Nothing draws the rest of it (date, category,
 * note, timestamps), so none of it is built.
 */
export function EntryInfoDialog({ open, onOpenChange, row, icon }: EntryInfoDialogProps) {
  const t = useTranslations('monthlyView.info')
  const ruleId = row?.source === 'rule' ? row.occurrence.recurrence.id : null
  const liveRule = useLedgerStore((state) =>
    ruleId === null ? undefined : state.recurrences.find((rule) => rule.id === ruleId),
  )
  // A rule deleted while its panel closes keeps showing what it was.
  const rule = row?.source === 'rule' ? (liveRule ?? row.occurrence.recurrence) : null
  const name = rule
    ? rule.template.name
    : row?.source === 'entry'
      ? row.entry.name
      : row?.source === 'installment'
        ? row.occurrence.installment.name
        : ''

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={name}
      description={t('description')}
      data-testid="entry-info"
      leading={
        <span
          aria-hidden
          className="flex size-icon-tile shrink-0 items-center justify-center rounded-sm bg-surface-muted text-foreground-muted"
        >
          <span className="flex size-icon-md items-center justify-center">{icon}</span>
        </span>
      }
    >
      {row === null ? null : rule ? (
        <RuleInfo rule={rule} />
      ) : row.source === 'rule' ? null : (
        <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
          <Field label={t('amount')}>
            <Amount
              value={
                row.source === 'entry'
                  ? row.entry.amount
                  : row.occurrence.installment.amountPerInstallment
              }
            />
          </Field>
        </dl>
      )}
    </ModalSheet>
  )
}

function RuleInfo({ rule }: { rule: Recurrence }) {
  const t = useTranslations('monthlyView.info')
  const format = useFormatters()
  const months = useMemo(() => differingMonths(rule), [rule])

  return (
    <div className="flex flex-col gap-4">
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
        <Field label={t('amount')}>
          <Amount value={rule.template.amount} />
        </Field>
        <Field label={t('repeats')}>{t('repeatsDay', { day: rule.template.day })}</Field>
        <Field label={t('since')}>{format.monthShort(rule.startMonth)}</Field>
        <Field label={t('ends')}>
          {rule.endMonth === null ? t('endsNever') : format.monthShort(rule.endMonth)}
        </Field>
      </dl>

      {months.length > 0 ? (
        <section className="flex flex-col gap-1" data-testid="entry-info-differing">
          <h3 className="m-0 text-caption font-semibold tracking-caps text-foreground-subtle uppercase">
            {t('differing')}
          </h3>
          <ul role="list" className="m-0 flex list-none flex-col p-0">
            {months.map((month) => (
              <DifferingMonthRow key={month.month} rule={rule} month={month} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function DifferingMonthRow({ rule, month }: { rule: Recurrence; month: DifferingMonth }) {
  const t = useTranslations('monthlyView.info')
  const format = useFormatters()
  const setRuleException = useLedgerStore((state) => state.setRuleException)
  const label = format.monthShort(month.month)
  const Icon = month.kind === 'skip' ? CalendarX : Pencil

  return (
    <li
      className="flex min-h-11 items-center gap-3"
      data-testid={`entry-info-month-${month.month}`}
    >
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface-muted text-foreground-muted"
      >
        <Icon className="size-icon-xs" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {month.kind === 'skip' ? (
          <>
            <span className="text-body text-foreground">{t('skipped', { month: label })}</span>
            <span className="text-caption text-foreground-muted">{t('skippedNote')}</span>
          </>
        ) : (
          <>
            <span className="numeric text-body text-foreground">
              {t('overridden', { month: label, amount: format.currency(month.template.amount) })}
            </span>
            {month.amountChanged ? (
              <span className="numeric text-caption text-foreground-muted">
                {t('ruleSays', { amount: format.currency(rule.template.amount) })}
              </span>
            ) : null}
          </>
        )}
      </span>
      <button
        type="button"
        aria-label={t('restoreLabel', { month: label })}
        className="shrink-0 rounded-sm px-2 py-1 text-body font-semibold text-primary-text transition-colors duration-fast ease-settle hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        onClick={() => setRuleException(rule.id, month.month, null)}
      >
        {t('restore')}
      </button>
    </li>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-caption text-foreground-muted">{label}</dt>
      <dd className="m-0 text-body text-foreground">{children}</dd>
    </div>
  )
}

function Amount({ value }: { value: Cents }) {
  const format = useFormatters()
  return <span className="numeric">{format.currency(value)}</span>
}
