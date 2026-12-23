import { CreditCard as CreditCardIcon } from 'lucide-react'
import { useId, useRef, useState, type FormEvent, type RefObject } from 'react'
import { useTranslations } from 'use-intl'
import { CardSelect } from '@/components/entries/EntryDetails'
import { AmountField } from '@/components/forms/AmountField'
import { ModalSheet } from '@/components/overlays/ModalSheet'
import { Button } from '@/components/ui/button'
import { findBill, isTotalTooLow, knownOnCard } from '@/domain/card-bills'
import type { CardId, CreditCard } from '@/domain/entities'
import type { ExpenseRow } from '@/domain/ledger'
import type { ParsedAmount } from '@/domain/money'
import type { Month } from '@/domain/month'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useFormatters } from '@/i18n/formatters'
import { useLedgerStore } from '@/stores/ledger-store'
import { useToastStore } from '@/stores/toast-store'

/** The example amount the "unreadable" message shows, in the reader's shape: 1.500,00. */
const EXAMPLE_AMOUNT_CENTS = 150000

type CardBillDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  month: Month
  /** The cards on offer, in order, the first one chosen — a single one when its total is being changed. */
  cards: readonly CreditCard[]
  /** The month's Despesas rows — what each card already holds comes from them. */
  rows: readonly ExpenseRow[]
  /** Where focus goes on close when the button that opened the form is gone. */
  fallbackFocus?: () => HTMLElement | null
}

/**
 * What a card's bill came to in the month on screen (`docs/decisions.md`, "A
 * card's bill is typed from the monthly view"). The total starts as what is
 * already on the card, so a bill of instalments only is saved as it opens. A
 * total below that is said to look too low and saved all the same: the entries
 * may be the wrong half.
 */
export function CardBillDialog({
  open,
  onOpenChange,
  month,
  cards,
  rows,
  fallbackFocus,
}: CardBillDialogProps) {
  const t = useTranslations('monthlyView.bill')
  const format = useFormatters()
  const formId = useId()
  const amountRef = useRef<HTMLInputElement>(null)

  return (
    <ModalSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('title')}
      description={t('description')}
      subtitle={<span className="text-caption text-foreground-muted">{format.month(month)}</span>}
      initialFocus={amountRef}
      fallbackFocus={fallbackFocus}
      data-testid="card-bill-form"
      footer={
        <>
          <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} size="lg" data-testid="card-bill-save">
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
          data-testid="card-bill-save-compact"
        >
          {t('save')}
        </Button>
      }
    >
      <CardBillFields
        formId={formId}
        month={month}
        cards={cards}
        rows={rows}
        amountRef={amountRef}
        onSaved={() => onOpenChange(false)}
      />
    </ModalSheet>
  )
}

type CardBillFieldsProps = Pick<CardBillDialogProps, 'month' | 'cards' | 'rows'> & {
  formId: string
  amountRef: RefObject<HTMLInputElement | null>
  onSaved: () => void
}

function CardBillFields({ formId, month, cards, rows, amountRef, onSaved }: CardBillFieldsProps) {
  const t = useTranslations('monthlyView.bill')
  const format = useFormatters()
  const setCardBill = useLedgerStore((state) => state.setCardBill)
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()

  const startingAmount = (id: CardId | undefined): ParsedAmount => {
    if (id === undefined) return { status: 'empty' }
    const typed = findBill(useLedgerStore.getState().cardBills, month, id)
    const cents = typed?.total ?? knownOnCard(rows, id)
    return typed || cents > 0 ? { status: 'valid', cents } : { status: 'empty' }
  }

  // Read once, as the form opens: saving takes the card off the list on offer.
  const [offered] = useState(cards)
  const [cardId, setCardId] = useState(offered[0]?.id)
  const [amount, setAmount] = useState(() => startingAmount(offered[0]?.id))
  const [submitted, setSubmitted] = useState(false)
  // The sheet stays clickable while it animates out: a second click must not save twice.
  const savedRef = useRef(false)

  if (cardId === undefined) return null
  const card = offered.find(({ id }) => id === cardId)
  const known = knownOnCard(rows, cardId)
  const total = amount.status === 'valid' ? amount.cents : null
  const tooLow = total !== null && isTotalTooLow({ bill: { cardId, month, total }, known })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (savedRef.current || cardId === undefined) return
    setSubmitted(true)
    if (total === null || total < 0) {
      amountRef.current?.focus()
      return
    }
    savedRef.current = true
    try {
      setCardBill({ cardId, month, total })
    } catch (error) {
      reportStaleWrite(error)
      return onSaved()
    }
    showToast({
      icon: CreditCardIcon,
      message: t('saved', { card: card?.name ?? cardId, amount: format.currency(total) }),
    })
    onSaved()
  }

  function amountError(): string | undefined {
    if (!submitted) return undefined
    if (amount.status === 'empty') return t('errors.required')
    if (amount.status === 'invalid') {
      return t('errors.unreadable', { example: format.amountInput(EXAMPLE_AMOUNT_CENTS) })
    }
    return amount.cents < 0 ? t('errors.negative') : undefined
  }

  return (
    <form id={formId} noValidate className="flex flex-col gap-3.5" onSubmit={handleSubmit}>
      <CardSelect
        cards={offered}
        value={cardId}
        allowNone={false}
        onChange={(next) => {
          if (next === null) return
          setCardId(next)
          setAmount(startingAmount(next))
          setSubmitted(false)
        }}
      />
      <AmountField
        key={cardId}
        ref={amountRef}
        label={t('totalLabel')}
        value={total}
        onChange={setAmount}
        error={amountError()}
        testId="card-bill-total"
      />
      {/* Always mounted, so a screen reader hears the warning when it appears. */}
      <p
        role="status"
        className="m-0 text-caption text-foreground-muted"
        data-testid="card-bill-known"
      >
        {tooLow
          ? t('tooLow', { amount: format.currency(known) })
          : known > 0
            ? t('known', { amount: format.currency(known) })
            : t('nothingKnown')}
      </p>
    </form>
  )
}
