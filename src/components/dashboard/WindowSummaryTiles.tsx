import { ArrowDownLeft, ArrowUpRight, CircleAlert, PiggyBank, Wallet } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import { ZERO_CENTS, type Cents } from '@/domain/money'
import type { MonthSummary } from '@/domain/totals'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'

type WindowSummaryTilesProps = {
  /** The window's totals, from `windowSummary` — nothing is summed here. */
  summary: MonthSummary
}

/**
 * The four tiles of `ui-kit/painel.card.html`: what came in, went out, was put
 * away and was left over the months being compared. Sobrou is the question the
 * screen answers, so it is the one figure in the display size; the other three
 * are its context. Whole units, as the mockup draws them.
 *
 * Sobrou below zero is amber with an alert icon, as in the month summary
 * (`docs/decisions.md`, "The Painel's four tiles"). Short by less than the
 * figure shows, it reads as zero, so the amber is also said in words.
 *
 * One row from 1200px up, where a tile with a long figure takes more of the
 * row and the last one wraps if they still do not fit; two by two from 960px,
 * and stacked below.
 */
export function WindowSummaryTiles({ summary }: WindowSummaryTilesProps) {
  const t = useTranslations('dashboard.totals')
  const format = useFormatters()
  const short = summary.netBalance < 0
  const readsAsZero = format.currencyWhole(summary.netBalance) === format.currencyWhole(ZERO_CENTS)

  return (
    <dl
      data-testid="dashboard-totals"
      className="grid gap-3.5 wide:grid-cols-2 rail:flex rail:flex-wrap"
    >
      <Tile
        icon={<ArrowDownLeft className="size-icon-sm" />}
        label={t('income')}
        value={summary.income}
        testId="dashboard-total-income"
      />
      <Tile
        icon={<ArrowUpRight className="size-icon-sm" />}
        label={t('expenses')}
        value={summary.expenses}
        testId="dashboard-total-expenses"
      />
      <Tile
        icon={<PiggyBank className="size-icon-sm" />}
        label={t('savings')}
        value={summary.savings}
        testId="dashboard-total-savings"
      />
      <Tile
        icon={
          short ? <CircleAlert className="size-icon-sm" /> : <Wallet className="size-icon-sm" />
        }
        label={t('netBalance')}
        value={summary.netBalance}
        hero
        attention={short}
        note={short && readsAsZero ? t('justBelowZero') : undefined}
        testId="dashboard-total-net-balance"
      />
    </dl>
  )
}

type TileProps = {
  icon: ReactNode
  label: string
  value: Cents
  /** The screen's one display-size figure. */
  hero?: boolean
  /** The solid amber pair, for a figure below zero. */
  attention?: boolean
  /** What the figure does not say, for a screen reader. */
  note?: string | undefined
  testId: string
}

function Tile({ icon, label, value, hero = false, attention = false, note, testId }: TileProps) {
  return (
    <div
      data-testid={testId}
      data-attention={attention}
      className={cn(
        'flex flex-1 flex-col gap-2 rounded-lg border px-4 py-3.5 shadow-sm',
        attention
          ? 'border-warning bg-warning text-warning-foreground'
          : 'border-border bg-surface text-foreground',
      )}
    >
      <dt
        className={cn(
          'flex items-center gap-2 text-caption tracking-caps uppercase',
          !attention && 'text-foreground-muted',
        )}
      >
        <span aria-hidden className={cn('flex shrink-0', !attention && 'text-foreground-subtle')}>
          {icon}
        </span>
        {label}
      </dt>
      <dd
        className={cn(
          'leading-tight',
          hero ? 'text-display font-bold tracking-tight' : 'text-title font-semibold',
        )}
      >
        <MoneyText value={value} whole />
        {note === undefined ? null : <span className="sr-only">{` ${note}`}</span>}
      </dd>
    </div>
  )
}
