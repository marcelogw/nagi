import { CalendarX, Pencil } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import type { Recurrence } from '@/domain/entities'
import type { MonthRow, StoredEntry } from '@/domain/ledger'
import type { Cents } from '@/domain/money'
import { differingMonths, type DifferingMonth, type TemplateField } from '@/domain/monthly-view'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { useLedgerStore } from '@/stores/ledger-store'

type EntryInfoDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The row whose details are shown — an income, an expense or a savings entry. */
  row: MonthRow<StoredEntry> | null
  /** The category's icon, `size-icon-md`, for the tile before the title. */
  icon: ReactNode
  /** The row's category, already labelled. */
  category: string
  /** The card the row is on, already named — `null` off a card. */
  card: string | null
  /** Where a savings entry's money was left — `null` when it does not say. */
  location?: string | null
  /** The return noted for a savings entry — `null` when none was. */
  yieldRate?: string | null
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
 * A single entry and an installment plan's month reuse the same field grid
 * (`docs/decisions.md`, "The monthly view's open gaps are built from existing
 * components"): an entry reads Valor · Data · Categoria · Cartão, a plan's
 * month Valor (one instalment) · Parcela · Categoria · Cartão, and either
 * ends with its Nota across the full width. Cartão shows only on a card, Nota
 * only when there is one; timestamps are not shown. A savings entry reads as
 * a single entry, with the Local and Rendimento its contribution recorded,
 * each only when given.
 */
export function EntryInfoDialog({
  open,
  onOpenChange,
  row,
  icon,
  category,
  card,
  location = null,
  yieldRate = null,
}: EntryInfoDialogProps) {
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
        <RuleInfo rule={rule} onGone={() => onOpenChange(false)} />
      ) : row.source === 'rule' ? null : (
        <SingleInfo
          row={row}
          category={category}
          card={card}
          location={location}
          yieldRate={yieldRate}
        />
      )}
    </ModalSheet>
  )
}

function SingleInfo({
  row,
  category,
  card,
  location,
  yieldRate,
}: {
  row: Exclude<MonthRow<StoredEntry>, { source: 'rule' }>
  category: string
  card: string | null
  location: string | null
  yieldRate: string | null
}) {
  const t = useTranslations('monthlyView.info')
  const format = useFormatters()
  const note =
    row.source === 'entry' ? row.entry.description : row.occurrence.installment.description

  return (
    <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
      {row.source === 'entry' ? (
        <>
          <Field label={t('amount')}>
            <Amount value={row.entry.amount} />
          </Field>
          <Field label={t('date')}>{format.date(row.entry.date)}</Field>
        </>
      ) : (
        <>
          <Field label={t('amount')}>
            <Amount value={row.occurrence.installment.amountPerInstallment} />
          </Field>
          <Field label={t('installment')}>
            <span className="numeric">
              {t('installmentOf', {
                number: row.occurrence.number,
                total: row.occurrence.installment.totalInstallments,
              })}
            </span>
          </Field>
        </>
      )}
      <Field label={t('category')}>{category}</Field>
      {card === null ? null : <Field label={t('card')}>{card}</Field>}
      {location === null ? null : <Field label={t('location')}>{location}</Field>}
      {yieldRate === null ? null : <Field label={t('yieldRate')}>{yieldRate}</Field>}
      {note ? (
        <Field label={t('note')} wide>
          <span className="break-words whitespace-pre-line">{note}</span>
        </Field>
      ) : null}
    </dl>
  )
}

/** `onGone` closes the panel, once a "Restaurar" finds the rule deleted in another tab. */
function RuleInfo({ rule, onGone }: { rule: Recurrence; onGone: () => void }) {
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
          <h3 className="m-0 text-caption font-semibold tracking-caps text-foreground-muted uppercase">
            {t('differing')}
          </h3>
          <ul role="list" className="m-0 flex list-none flex-col p-0">
            {months.map((month) => (
              <DifferingMonthRow key={month.month} rule={rule} month={month} onGone={onGone} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

function DifferingMonthRow({
  rule,
  month,
  onGone,
}: {
  rule: Recurrence
  month: DifferingMonth
  onGone: () => void
}) {
  const t = useTranslations('monthlyView.info')
  const format = useFormatters()
  const setRuleException = useLedgerStore((state) => state.setRuleException)
  const reportStaleWrite = useReportStaleWrite()
  const label = format.monthShort(month.month)
  const Icon = month.kind === 'skip' ? CalendarX : Pencil
  // Spelled out, never assembled: `check-messages` reads literal keys.
  const fieldName: Record<Exclude<TemplateField, 'amount'>, string> = {
    name: t('fields.name'),
    day: t('fields.day'),
    categoryId: t('fields.category'),
    cardId: t('fields.card'),
    description: t('fields.note'),
    tagIds: t('fields.tags'),
  }
  // The amount has its own line; the rest are named in one.
  const otherChanges =
    month.kind === 'override'
      ? month.changed.flatMap((field) => (field === 'amount' ? [] : [fieldName[field]]))
      : []

  function restore() {
    try {
      setRuleException(rule.id, month.month, null)
    } catch (error) {
      reportStaleWrite(error)
      onGone()
    }
  }

  return (
    <li
      className="flex min-h-touch items-center gap-3"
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
            {month.changed.includes('amount') ? (
              <span className="numeric text-caption text-foreground-muted">
                {t('ruleSays', { amount: format.currency(rule.template.amount) })}
              </span>
            ) : null}
            {otherChanges.length > 0 ? (
              <span className="text-caption text-foreground-muted">
                {t('differsIn', { fields: format.list(otherChanges) })}
              </span>
            ) : null}
          </>
        )}
      </span>
      <button
        type="button"
        aria-label={t('restoreLabel', { month: label })}
        className="relative shrink-0 touch-area rounded-sm px-2 py-1 text-body font-semibold text-primary-text transition-colors duration-fast ease-settle hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        onClick={restore}
      >
        {t('restore')}
      </button>
    </li>
  )
}

export function Field({
  label,
  wide = false,
  children,
}: {
  label: string
  /** Across both columns — for free text, which a half-width cell would wrap early. */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-col', wide && 'col-span-2')}>
      <dt className="text-caption text-foreground-muted">{label}</dt>
      <dd className="m-0 text-body text-foreground">{children}</dd>
    </div>
  )
}

export function Amount({ value }: { value: Cents }) {
  const format = useFormatters()
  return <span className="numeric">{format.currency(value)}</span>
}
