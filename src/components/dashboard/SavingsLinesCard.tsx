import { useId } from 'react'
import { useTranslations } from 'use-intl'
import type { MonthlySummary } from '@/domain/analytics'
import { chartScale, depthOf } from '@/domain/chart-scale'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { AxisLabels, ChartCard, MonthName } from './ChartCard'
import { MonthsTable } from './MonthsTable'

/** A line's points, in the mockup's pixels. The last month's is the larger one. */
const DOT_RADIUS = 2.5
const LAST_DOT_RADIUS = 4

/** The second line starts this long after the first, and dots this long after their line. */
const LINE_DELAY_MS = 120
const DOTS_DELAY_MS = 300

/** The two lines, in the order they are drawn and named. */
const SERIES = [
  {
    id: 'savings',
    stroke: 'stroke-primary',
    fill: 'fill-primary',
    of: (month) => month.savings,
  },
  {
    id: 'netBalance',
    stroke: 'stroke-success',
    fill: 'fill-success',
    of: (month) => month.netBalance,
  },
] as const satisfies readonly {
  id: string
  stroke: string
  fill: string
  of: (month: MonthlySummary) => Cents
}[]

type SavingsLinesCardProps = {
  /** Oldest first, from `monthlySummaries` — no month is summed here. */
  months: readonly MonthlySummary[]
}

/**
 * "Guardou e sobrou no período" — what was put away and what was left over,
 * month by month, as two lines (`ui-kit/painel.card.html`). Sobrou can close
 * below zero, and its line then crosses the zero line (`docs/decisions.md`,
 * "The Painel's two lines").
 *
 * The plot is as wide as its card: everything across it is a percentage, so
 * the strokes, dots and text keep their size and nothing is measured. A screen
 * reader gets the figures as a table, and a pointer gets a month's two amounts
 * as the tooltip of its stretch of the plot.
 */
export function SavingsLinesCard({ months }: SavingsLinesCardProps) {
  const t = useTranslations('dashboard')
  const format = useFormatters()
  const titleId = useId()

  const labels: Record<(typeof SERIES)[number]['id'], string> = {
    savings: t('totals.savings'),
    netBalance: t('totals.netBalance'),
  }
  const series = SERIES.map((one) => ({ ...one, label: labels[one.id] }))
  const scale = chartScale(months.flatMap((month) => SERIES.map(({ of }) => of(month))))
  const last = months.length - 1
  /** Across, 0–100: the first month on the axis and the last at the far edge. One alone is centred. */
  const xOf = (index: number) => (last === 0 ? 50 : (index / last) * 100)
  /** Down, 0–100. */
  const yOf = (value: number) => depthOf(value, scale) * 100
  const monthWidth = 100 / Math.max(1, last)

  return (
    <ChartCard
      titleId={titleId}
      title={t('savingsLines.title')}
      subtitle={t('savingsLines.subtitle')}
      testId="savings-lines"
      aside={
        <ul
          aria-hidden
          className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-caption text-foreground-muted"
        >
          {series.map(({ id, fill, label }) => (
            <li key={id} className="flex items-center gap-1.5">
              <svg viewBox="0 0 9 9" className="size-2.25">
                <circle cx="4.5" cy="4.5" r="4.5" className={fill} />
              </svg>
              {label}
            </li>
          ))}
        </ul>
      }
    >
      <div aria-hidden className="flex gap-2">
        <AxisLabels ticks={scale.ticks} className="h-40" />
        {/* The margin is the room the last month's name and dot need past the plot. */}
        <div className="me-3 flex min-w-0 flex-1 flex-col gap-2">
          <div className="relative h-40">
            <svg className="absolute inset-0 size-full overflow-visible">
              {scale.ticks.map((tick) => (
                <line
                  key={tick}
                  x1="0"
                  x2="100%"
                  y1={`${yOf(tick)}%`}
                  y2={`${yOf(tick)}%`}
                  shapeRendering="crispEdges"
                  className={tick === 0 ? 'stroke-border-strong' : 'stroke-border'}
                />
              ))}
              <line
                x1="0"
                x2="0"
                y1="0"
                y2="100%"
                shapeRendering="crispEdges"
                className="stroke-border-strong"
              />
            </svg>
            {/* Keyed by its months: another window draws itself in again. */}
            <div key={`${months.at(0)?.month}/${months.length}`}>
              {series.map(({ id, stroke, fill, of }, position) => (
                <div key={id}>
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 size-full animate-draw-x overflow-visible motion-reduce:animate-none"
                    style={{ animationDelay: `${position * LINE_DELAY_MS}ms` }}
                  >
                    <polyline
                      points={months
                        .map((month, index) => `${xOf(index)},${yOf(of(month))}`)
                        .join(' ')}
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      className={stroke}
                      data-testid={`savings-line-${id}`}
                    />
                  </svg>
                  <svg
                    className="absolute inset-0 size-full animate-dots-in overflow-visible motion-reduce:animate-none"
                    style={{ animationDelay: `${position * LINE_DELAY_MS + DOTS_DELAY_MS}ms` }}
                  >
                    {months.map((month, index) => (
                      <circle
                        key={month.month}
                        cx={`${xOf(index)}%`}
                        cy={`${yOf(of(month))}%`}
                        r={index === last ? LAST_DOT_RADIUS : DOT_RADIUS}
                        strokeWidth="2"
                        className={cn(stroke, index === last ? fill : 'fill-surface')}
                        data-testid={`savings-dot-${id}`}
                      />
                    ))}
                  </svg>
                </div>
              ))}
            </div>
            <svg className="absolute inset-0 size-full">
              {months.map((month, index) => (
                <rect
                  key={month.month}
                  x={`${xOf(index) - monthWidth / 2}%`}
                  width={`${monthWidth}%`}
                  height="100%"
                  fill="none"
                  pointerEvents="all"
                  data-testid="savings-lines-month"
                >
                  <title>
                    {[
                      format.month(month.month),
                      ...series.map(({ label, of }) => `${label}: ${format.currency(of(month))}`),
                    ].join('\n')}
                  </title>
                </rect>
              ))}
            </svg>
          </div>
          {/* Each name is centred on a box of no width, which stands under its point. */}
          <div className={cn('flex', last === 0 ? 'justify-center' : 'justify-between')}>
            {months.map((month, index) => (
              <span key={month.month} className="flex w-0 justify-center">
                <MonthName
                  name={format.monthAbbr(month.month)}
                  index={index}
                  count={months.length}
                />
              </span>
            ))}
          </div>
        </div>
      </div>

      <MonthsTable titleId={titleId} months={months} series={series} />
    </ChartCard>
  )
}
