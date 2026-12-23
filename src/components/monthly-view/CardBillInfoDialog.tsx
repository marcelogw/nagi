import { CircleAlert, CreditCard } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { isTotalTooLow } from '@/domain/card-bills'
import type { BillRow } from '@/domain/ledger'
import { useFormatters } from '@/i18n/formatters'
import { Amount, Field } from './EntryInfoDialog'

type CardBillInfoDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  row: BillRow | null
  /** The card's name. */
  card: string
}

/**
 * The info panel of a card bill's remainder: the typed total and how it
 * divides, in the field grid of `EntryInfoDialog`. A total the card's rows
 * exceed says so, in words and with an icon, instead of a negative remainder.
 */
export function CardBillInfoDialog({ open, onOpenChange, row, card }: CardBillInfoDialogProps) {
  const t = useTranslations('monthlyView.bill')
  const format = useFormatters()

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('other')}
      description={t('info.description')}
      data-testid="card-bill-info"
      leading={
        <span
          aria-hidden
          className="flex size-icon-tile shrink-0 items-center justify-center rounded-sm bg-surface-muted text-foreground-muted"
        >
          <CreditCard className="size-icon-md" />
        </span>
      }
    >
      {row ? (
        <div className="flex flex-col gap-4">
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
            <Field label={t('info.total')}>
              <Amount value={row.bill.total} />
            </Field>
            <Field label={t('info.card')}>{card}</Field>
            <Field label={t('info.known')}>
              <Amount value={row.known} />
            </Field>
            <Field label={t('info.remainder')}>
              <Amount value={row.remainder} />
            </Field>
          </dl>
          {isTotalTooLow(row) ? (
            <p className="m-0 flex items-start gap-2 text-body text-foreground">
              <CircleAlert aria-hidden className="size-icon-sm shrink-0" />
              {t('tooLow', { amount: format.currency(row.known) })}
            </p>
          ) : null}
        </div>
      ) : null}
    </ModalSheet>
  )
}
