import { useId, useMemo, useRef } from 'react'
import { Check, ChevronDown, ChevronUp, Plus } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { SegmentedControl, type SegmentedOption } from '@/components/forms/SegmentedControl'
import { Textarea } from '@/components/forms/Textarea'
import {
  MAX_TOTAL_INSTALLMENTS,
  MIN_TOTAL_INSTALLMENTS,
  type CardId,
  type CategoryType,
  type CreditCard,
} from '@/domain/entities'
import type { Payment, Repeat } from '@/domain/entry-form'
import { cn } from '@/lib/utils'

/** The value the Cartão select uses for "Sem cartão" — no card id collides with it. */
const NO_CARD = 'none'

type EntryDetailsProps = {
  type: CategoryType
  repeat: Repeat
  cards: readonly CreditCard[]
  cardId: CardId | null
  description: string
  payment: Payment
  installmentCount: number
  /**
   * Set when the form edits an installment plan: it stays one, so Pagamento is
   * not offered and the card cannot be taken away — "Sem cartão" is left out.
   */
  plan: boolean
  /** Set when the chosen card was refused: the message under Cartão. */
  cardError?: string
  /** Owned by the form, which opens the section to show `cardError`. */
  open: boolean
  onOpenChange: (open: boolean) => void
  onCardChange: (cardId: CardId | null) => void
  onDescriptionChange: (description: string) => void
  onPaymentChange: (payment: Payment) => void
  onInstallmentCountChange: (count: number) => void
}

/**
 * "Adicionar detalhes" — the #147 review's frame 5 (`docs/decisions.md`,
 * "\"Adicionar detalhes\" opens in place"). A link that expands a section in
 * the form itself, with the foundation's collapse motion; it reads "Ocultar
 * detalhes" while open, and closed it summarises what was filled in.
 *
 * Cartão shows only for an expense, and only when a card exists; Nota for
 * every type. With a card on an expense entered once, Pagamento (À vista ·
 * Parcelado) follows it, and Parcelado shows Parcelas, 2× to 48×. A collapsed section is `inert`, so its fields leave the tab
 * order with it, and it keeps what was typed.
 */
export function EntryDetails({
  type,
  repeat,
  cards,
  cardId,
  description,
  payment,
  installmentCount,
  plan,
  cardError,
  open,
  onOpenChange,
  onCardChange,
  onDescriptionChange,
  onPaymentChange,
  onInstallmentCountChange,
}: EntryDetailsProps) {
  const t = useTranslations('entryForm.details')
  const bodyId = useId()
  const cardFieldRef = useRef<HTMLDivElement>(null)
  const hasCardError = cardError !== undefined

  const showCard = type === 'expense' && (cards.length > 0 || hasCardError)
  const card = showCard ? cards.find((c) => c.id === cardId) : undefined
  const hasNote = description.trim() !== ''
  // A rule and an installment plan are two schedules: Pagamento is for once.
  const canSplit = type === 'expense' && repeat === 'once'
  const showPayment = canSplit && card !== undefined && !plan
  const split = canSplit && card !== undefined && (plan || payment === 'installments')

  function closedSuffix(): string {
    if (card !== undefined) {
      const count = split ? installmentCount : undefined
      if (count !== undefined) {
        return hasNote
          ? t('summaryCardCountNote', { card: card.name, count })
          : t('summaryCardCount', { card: card.name, count })
      }
      return hasNote
        ? t('summaryCardNote', { card: card.name })
        : t('summaryCard', { card: card.name })
    }
    if (hasNote) return t('summaryNote')
    if (!showCard) return t('fieldsNote')
    return canSplit ? t('fieldsCardInstallments') : t('fieldsCard')
  }

  const paymentOptions: SegmentedOption<Payment>[] = [
    { value: 'upfront', label: t('paymentUpfront') },
    { value: 'installments', label: t('paymentInstallments') },
  ]

  const placeholders: Record<CategoryType, string> = {
    expense: repeat === 'monthly' ? t('notePlaceholder.expenseRule') : t('notePlaceholder.expense'),
    income: t('notePlaceholder.income'),
    savings: t('notePlaceholder.savings'),
  }
  const placeholder = placeholders[type]

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        data-testid="entry-details-toggle"
        onClick={() => onOpenChange(!open)}
        className="relative inline-flex touch-area items-center gap-1.5 self-start rounded-sm py-1 pr-2 text-body font-semibold text-primary-text transition-colors duration-fast ease-settle hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
      >
        {open ? (
          <ChevronUp aria-hidden className="size-icon-xs shrink-0" />
        ) : (
          <Plus aria-hidden className="size-icon-xs shrink-0" />
        )}
        {open ? (
          t('hide')
        ) : (
          <span>
            {t('show')}{' '}
            <span
              data-testid="entry-details-summary"
              className="font-regular text-foreground-muted"
            >
              {closedSuffix()}
            </span>
          </span>
        )}
      </button>

      <div
        id={bodyId}
        inert={!open}
        onTransitionEnd={(event) => {
          // Focused while the section still had no height, the field in error
          // could not be scrolled to; it can once the section has opened.
          if (event.target === event.currentTarget && open && hasCardError) {
            cardFieldRef.current?.scrollIntoView({ block: 'nearest' })
          }
        }}
        className={cn(
          'grid transition-all duration-base ease-settle motion-reduce:transition-none',
          open ? 'grid-rows-(--rows-expanded)' : 'grid-rows-(--rows-collapsed)',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          {/* The gap sits inside the clipped box, so a closed section takes no room. */}
          <div className="flex flex-col gap-4 pt-4">
            {showCard ? (
              <CardSelect
                ref={cardFieldRef}
                cards={cards}
                value={cardId}
                allowNone={!plan}
                error={cardError}
                onChange={onCardChange}
              />
            ) : null}
            {showPayment ? (
              <div className="flex flex-col gap-2">
                {/* The group is named by its aria-label; this is the same word, drawn. */}
                <span aria-hidden className="text-body font-medium text-foreground">
                  {t('paymentLabel')}
                </span>
                <SegmentedControl
                  options={paymentOptions}
                  value={payment}
                  onChange={onPaymentChange}
                  label={t('paymentLabel')}
                  data-testid="entry-payment"
                />
              </div>
            ) : null}
            {split ? (
              <CountSelect value={installmentCount} onChange={onInstallmentCountChange} />
            ) : null}
            <Textarea
              label={t('noteLabel')}
              labelSuffix={t('noteOptional')}
              placeholder={placeholder}
              value={description}
              onChange={(event) => onDescriptionChange(event.target.value)}
              data-testid="entry-note"
            />
          </div>
        </div>
      </div>
    </div>
  )
}

type CardSelectProps = {
  cards: readonly CreditCard[]
  value: CardId | null
  /** Whether "Sem cartão" is offered — not for an installment plan, which needs a card. */
  allowNone: boolean
  error?: string
  ref?: React.RefObject<HTMLDivElement | null>
  onChange: (cardId: CardId | null) => void
}

/** The card's colour as the frame draws it: a dot on a muted 28px tile. */
function CardDot({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface-muted"
    >
      <span className="size-3 rounded-full" style={{ background: color }} />
    </span>
  )
}

/** "Cartão": "Sem cartão" first, then the cards in their own order. */
export function CardSelect({ cards, value, allowNone, error, ref, onChange }: CardSelectProps) {
  const t = useTranslations('entryForm.details')
  const triggerId = useId()
  const errorId = `${triggerId}-error`
  const ordered = useMemo(() => cards.toSorted((a, b) => a.order - b.order), [cards])
  const selected = ordered.find((card) => card.id === value)

  return (
    <div ref={ref} className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={triggerId}>
        {t('cardLabel')}
      </label>
      <SelectPrimitive.Root
        // Nothing is chosen while in error, so "Sem cartão" counts as a choice too.
        value={selected?.id ?? (error === undefined && allowNone ? NO_CARD : '')}
        onValueChange={(next) => {
          // Radix reports '' by itself when the chosen card leaves the list.
          if (next !== '') onChange(next === NO_CARD ? null : (next as CardId))
        }}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          data-testid="entry-card"
          aria-invalid={error !== undefined || undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          className={cn(
            'relative flex touch-area items-center gap-2.5 rounded-md border bg-surface px-2.5 py-1.5 text-left transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
            error !== undefined ? 'border-danger' : 'border-input hover:border-border-strong',
          )}
        >
          {selected ? <CardDot color={selected.color} /> : null}
          <span
            className={cn(
              'min-w-0 flex-1 truncate py-0.5 text-body',
              selected ? 'text-foreground' : 'text-foreground-muted',
            )}
          >
            <SelectPrimitive.Value placeholder={t('cardPlaceholder')}>
              {selected?.name ?? t('noCard')}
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
              {[...(allowNone ? [undefined] : []), ...ordered].map((card) => (
                <SelectPrimitive.Item
                  key={card?.id ?? NO_CARD}
                  value={card?.id ?? NO_CARD}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                >
                  {card ? <CardDot color={card.color} /> : null}
                  <SelectPrimitive.ItemText>
                    {card ? card.name : t('noCard')}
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
      {error !== undefined ? (
        <span id={errorId} role="alert" className="text-body text-danger">
          {error}
        </span>
      ) : null}
    </div>
  )
}

/** Every count "Parcelas" offers, 2× to 48× (invariant 7). */
const INSTALLMENT_COUNTS = Array.from(
  { length: MAX_TOTAL_INSTALLMENTS - MIN_TOTAL_INSTALLMENTS + 1 },
  (_, index) => MIN_TOTAL_INSTALLMENTS + index,
)

type CountSelectProps = {
  value: number
  onChange: (count: number) => void
}

/** "Parcelas": the plan's number of instalments, as the frame draws it — a narrow select. */
function CountSelect({ value, onChange }: CountSelectProps) {
  const t = useTranslations('entryForm.details')
  const triggerId = useId()

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={triggerId}>
        {t('installmentsLabel')}
      </label>
      <SelectPrimitive.Root value={String(value)} onValueChange={(next) => onChange(Number(next))}>
        <SelectPrimitive.Trigger
          id={triggerId}
          data-testid="entry-installments"
          className="relative flex touch-area w-40 items-center gap-2.5 rounded-md border border-input bg-surface px-2.5 py-1.5 text-left transition-colors duration-fast ease-settle hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
        >
          <span className="numeric min-w-0 flex-1 truncate py-0.5 text-body text-foreground">
            <SelectPrimitive.Value>{t('installmentCount', { count: value })}</SelectPrimitive.Value>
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
              {INSTALLMENT_COUNTS.map((count) => (
                <SelectPrimitive.Item
                  key={count}
                  value={String(count)}
                  className="numeric flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                >
                  <SelectPrimitive.ItemText>
                    {t('installmentCount', { count })}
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
    </div>
  )
}
