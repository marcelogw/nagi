import type { LucideIcon } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { useFormatters } from '@/i18n/formatters'

/** The lines the card shows before "See all" — as many as the anchor draws. */
const COLLAPSED_BARS = 5

/** One line of the breakdown, already labelled: a category, or the month's installments. */
export type SpendingBar = {
  key: string
  label: string
  Icon: LucideIcon | undefined
  /** The category's own colour; without one the bar is the neutral expense slate. */
  color: string | undefined
  total: Cents
  /** The bar's length against the largest line, 0–1. */
  share: number
}

type SpendingBreakdownCardProps = {
  month: Month
  /** Largest first, from `spendingBreakdown` — nothing is sorted or summed here. */
  bars: readonly SpendingBar[]
}

/**
 * "Para onde foi o dinheiro" — the month's expenses by category as ranked bars
 * (`ui-kit/visao-mensal.card.html`, the right rail's second card).
 *
 * The bars are decoration for a screen reader: each line already says its
 * name and amount, so colour and length never carry anything alone. Past the
 * first five, "See all N →" lists the rest in place, as a column's group does.
 */
export function SpendingBreakdownCard({ month, bars }: SpendingBreakdownCardProps) {
  const t = useTranslations('monthlyView.breakdown')
  const format = useFormatters()
  const titleId = useId()
  const list = useRef<HTMLUListElement>(null)
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? bars : bars.slice(0, COLLAPSED_BARS)

  return (
    <section
      aria-labelledby={titleId}
      data-testid="spending-breakdown"
      className="flex flex-col gap-3.5 rounded-lg border border-border bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-col gap-0.5">
        <h3 id={titleId} className="font-heading text-subhead font-bold text-foreground">
          {t('title')}
        </h3>
        <p className="text-caption text-foreground-muted">
          {t('subtitle', { month: format.monthName(month, { sentenceStart: true }) })}
        </p>
      </div>
      <ul
        ref={list}
        tabIndex={-1}
        className="flex flex-col gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {shown.map(({ key, label, Icon, color, total, share }) => (
          <li key={key} data-testid="spending-bar" className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-body text-foreground">
              <span className="flex min-w-0 items-center gap-2">
                {Icon ? (
                  <Icon aria-hidden className="size-icon-xs shrink-0 text-foreground-muted" />
                ) : null}
                <span className="truncate">{label}</span>
              </span>
              <MoneyText value={total} />
            </div>
            <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-muted">
              {/* The width and the category's colour are user data, so they are inline. */}
              <div
                className="h-full origin-left animate-grow-x rounded-full bg-expense-strong motion-reduce:animate-none"
                style={{ width: `${share * 100}%`, backgroundColor: color }}
              />
            </div>
          </li>
        ))}
      </ul>
      {shown.length < bars.length ? (
        <button
          type="button"
          className="relative -mx-2 touch-area self-start rounded-sm px-2 py-1 text-caption font-semibold text-primary-text transition-colors duration-fast ease-settle hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
          onClick={() => {
            // The link leaves with the cap: focus goes to the list it completed.
            list.current?.focus()
            setShowAll(true)
          }}
        >
          {t('seeAll', { count: bars.length })}
        </button>
      ) : null}
    </section>
  )
}
