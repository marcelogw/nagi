import { useId, useState } from 'react'
import { useTranslations } from 'use-intl'
import { useCategoryDisplay } from '@/components/categories/categoryDisplay'
import { MoneyText } from '@/components/data-display/MoneyText'
import { SegmentedControl } from '@/components/forms/SegmentedControl'
import type { DistributionLine } from '@/domain/analytics'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'
import { roundHalfAway } from '@/lib/round'
import { cn } from '@/lib/utils'
import { ChartCard } from './ChartCard'

/** The ring, in the mockup's pixels: `size-32` below is `SIZE`. */
const SIZE = 128
const RADIUS = 52
const THICKNESS = 19
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Left empty between two slices, so that hue is never what tells them apart. */
const GAP = 2
/** The least a slice is drawn with, however small its share. */
const SMALLEST_SLICE = 0.5

/** The longest figure the ring's hole holds at body size; a longer one is set smaller. */
const BODY_FIGURE_LENGTH = 9

/** What the amounts are: the window added up, or its average month. */
type Mode = 'average' | 'accumulated'

type SpendingDonutCardProps = {
  /** Largest first, from `categoryDistribution` — nothing is sorted or summed here. */
  lines: readonly DistributionLine[]
  /** All the window's expenses, and what they come to in an average month. */
  total: Cents
  average: Cents
  /** The window's months, already worded. */
  range: string
}

/**
 * "Distribuição das despesas" — where the window's expenses went, as a ring
 * with its list (`ui-kit/painel.card.html`), in total or per average month.
 *
 * The ring is decoration for a screen reader: the list says every line's name,
 * amount and share, in the ring's own order (`docs/decisions.md`, "The Painel's
 * donut").
 */
export function SpendingDonutCard({ lines, total, average, range }: SpendingDonutCardProps) {
  const t = useTranslations('dashboard.distribution')
  const format = useFormatters()
  const display = useCategoryDisplay()
  const titleId = useId()
  const [mode, setMode] = useState<Mode>('accumulated')

  const amountOf = (line: { total: Cents; average: Cents }) =>
    mode === 'accumulated' ? line.total : line.average
  const figure = amountOf({ total, average })
  const slices = lines.map((line, index) => ({
    ...lineDisplay(line),
    amount: amountOf(line),
    share: line.share,
    // How far round the ring the lines before this one reach.
    start: lines.slice(0, index).reduce((reached, { share }) => reached + share, 0),
  }))

  function lineDisplay(line: DistributionLine): {
    key: string
    label: string
    /** The category's own colour, which is user data; without one the line is neutral. */
    color?: string | undefined
    neutral: { stroke: string; fill: string }
  } {
    const slate = { stroke: 'stroke-expense-strong', fill: 'fill-expense-strong' }
    switch (line.kind) {
      case 'installment':
        return { key: line.kind, label: t('installments'), neutral: slate }
      case 'bill':
        return {
          key: line.kind,
          label: t('bill'),
          neutral: { stroke: 'stroke-expense', fill: 'fill-expense' },
        }
      case 'rest':
        return {
          key: line.kind,
          label: t('rest'),
          neutral: { stroke: 'stroke-foreground-subtle', fill: 'fill-foreground-subtle' },
        }
      case 'category': {
        const { label, color } = display(line.categoryId)
        return { key: `category:${line.categoryId}`, label, color, neutral: slate }
      }
    }
  }

  return (
    <ChartCard
      titleId={titleId}
      title={t('title')}
      subtitle={t('subtitle', { range })}
      testId="spending-donut"
      aside={
        <div className="shrink-0 whitespace-nowrap">
          <SegmentedControl
            compact
            options={[
              { value: 'average', label: t('average') },
              { value: 'accumulated', label: t('accumulated') },
            ]}
            value={mode}
            onChange={setMode}
            label={t('mode')}
            data-testid="spending-donut-mode"
          />
        </div>
      }
    >
      <div className="flex flex-1 flex-col items-center gap-4 wide:flex-row wide:gap-5">
        <div className="relative size-32 shrink-0">
          <svg aria-hidden viewBox={`0 0 ${SIZE} ${SIZE}`} className="size-full -rotate-90">
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={THICKNESS}
              className="stroke-surface-muted"
            />
            {slices.map(({ key, label, color, neutral, amount, share, start }) => {
              // One line alone is the whole ring, with nothing to be apart from.
              const gap = slices.length > 1 ? GAP : 0
              const drawn = Math.max(SMALLEST_SLICE, share * CIRCUMFERENCE - gap)
              return (
                <circle
                  key={key}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  strokeWidth={THICKNESS}
                  strokeDasharray={`${drawn} ${CIRCUMFERENCE - drawn}`}
                  strokeDashoffset={-start * CIRCUMFERENCE}
                  className={neutral.stroke}
                  style={{ stroke: color }}
                  data-testid="spending-donut-slice"
                >
                  <title>{`${label}: ${format.currency(amount)}`}</title>
                </circle>
              )
            })}
          </svg>
          <p
            className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"
            data-testid="spending-donut-total"
          >
            <span
              className={cn(
                'font-semibold text-foreground',
                format.currencyWhole(figure).length > BODY_FIGURE_LENGTH
                  ? 'text-caption'
                  : 'text-body',
              )}
            >
              <MoneyText value={figure} whole />
            </span>{' '}
            <span className="text-caption text-foreground-muted">
              {mode === 'accumulated' ? t('total') : t('perMonth')}
            </span>
          </p>
        </div>
        <ul className="flex w-full min-w-0 flex-1 flex-col gap-2 text-caption">
          {slices.map(({ key, label, color, neutral, amount, share }) => (
            <li key={key} className="flex items-center gap-2" data-testid="spending-donut-line">
              <svg aria-hidden viewBox="0 0 9 9" className="size-2.25 shrink-0">
                <rect
                  width="9"
                  height="9"
                  rx="3"
                  className={neutral.fill}
                  style={{ fill: color }}
                />
              </svg>
              <span className="min-w-0 flex-1 truncate text-foreground">{label}</span>{' '}
              <span className="text-foreground-muted">
                <MoneyText value={amount} whole />
              </span>{' '}
              <span className="numeric w-9 text-right text-foreground-subtle">
                {format.percent(roundHalfAway(share * 100))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  )
}
