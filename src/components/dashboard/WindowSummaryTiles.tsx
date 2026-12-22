import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleAlert,
  PiggyBank,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import type { MonthlyChange } from '@/domain/analytics'
import { ZERO_CENTS, type Cents } from '@/domain/money'
import type { MonthSummary } from '@/domain/totals'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'

type WindowSummaryTilesProps = {
  /** The window's totals, from `windowSummary` — nothing is summed here. */
  summary: MonthSummary
  /** The last month against the one before it, or `null` with one month alone. */
  change: Record<keyof MonthSummary, MonthlyChange> | null
}

/**
 * Each badge's colours, as `renderKpis` in the mockup pairs them: the tile's
 * own family, whichever way the change went. It names the figure and never
 * judges it, so spending more is not red and earning less is not either.
 */
const CHANGE_TONE = {
  income: 'bg-success-tint text-success-text',
  expenses: 'bg-surface-muted text-foreground-muted',
  savings: 'bg-primary-tint text-primary-text',
  netBalance: 'bg-success-tint text-success-text',
} satisfies Record<keyof MonthSummary, string>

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
 * Under each figure, how the last month moved from the one before it.
 *
 * One row from 1200px up, where a tile with a long figure takes more of the
 * row and the last one wraps if they still do not fit; two by two from 960px,
 * and stacked below.
 */
export function WindowSummaryTiles({ summary, change }: WindowSummaryTilesProps) {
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
        change={change?.income}
        changeTone={CHANGE_TONE.income}
        testId="dashboard-total-income"
      />
      <Tile
        icon={<ArrowUpRight className="size-icon-sm" />}
        label={t('expenses')}
        value={summary.expenses}
        change={change?.expenses}
        changeTone={CHANGE_TONE.expenses}
        testId="dashboard-total-expenses"
      />
      <Tile
        icon={<PiggyBank className="size-icon-sm" />}
        label={t('savings')}
        value={summary.savings}
        change={change?.savings}
        changeTone={CHANGE_TONE.savings}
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
        change={change?.netBalance}
        changeTone={CHANGE_TONE.netBalance}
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
  change: MonthlyChange | undefined
  changeTone: string
  testId: string
}

function Tile({
  icon,
  label,
  value,
  hero = false,
  attention = false,
  note,
  change,
  changeTone,
  testId,
}: TileProps) {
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
      {change === undefined ? null : (
        <dd className="flex">
          {/* Amber has no tint, so on the solid tile the change is plain text. */}
          <ChangeBadge change={change} className={attention ? undefined : cn('px-2', changeTone)} />
        </dd>
      )}
    </div>
  )
}

type ChangeBadgeProps = {
  change: MonthlyChange
  className: string | undefined
}

/**
 * The change as a percent, or in money when the previous month was zero and
 * there is no percent to give. The arrow follows the figure as printed: what
 * rounds to zero points nowhere.
 */
function ChangeBadge({ change, className }: ChangeBadgeProps) {
  const t = useTranslations('dashboard.totals')
  const format = useFormatters()
  const { difference, ratio } = change
  const whole = roundHalfAway(ratio === null ? difference / 100 : ratio * 100)

  return (
    <span
      className={cn(
        'flex items-center gap-1 rounded-sm py-1 text-caption leading-tight font-semibold',
        className,
      )}
    >
      {whole === 0 ? null : (
        <span aria-hidden className="flex shrink-0">
          {whole > 0 ? (
            <TrendingUp className="size-icon-xs" />
          ) : (
            <TrendingDown className="size-icon-xs" />
          )}
        </span>
      )}
      {t('change', {
        change:
          ratio === null ? format.currencyWholeChange(difference) : format.percentChange(whole),
      })}
    </span>
  )
}

/**
 * To the nearest whole, a half going away from zero as `Intl` rounds one;
 * `Math.round` lifts −0.5. The float's noise goes first: 0.145 * 100 is
 * 14.499999999999998, and that is a half.
 */
function roundHalfAway(value: number): number {
  return Math.sign(value) * Math.round(Number(Math.abs(value).toFixed(6)))
}
