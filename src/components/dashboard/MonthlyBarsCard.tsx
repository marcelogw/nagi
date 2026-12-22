import { useId } from 'react'
import { useTranslations } from 'use-intl'
import { unspent, type MonthlySummary } from '@/domain/analytics'
import { chartScale, depthOf, type ChartScale } from '@/domain/chart-scale'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { AxisLabels, ChartCard, MonthName, NAMED_MONTHS } from './ChartCard'
import { MonthsTable } from './MonthsTable'

/**
 * The plot, in the mockup's pixels. A month is drawn in its own `PLOT_WIDTH`
 * box and squeezed sideways when there is less room than that, so twelve
 * months fit a phone with nothing measured. `h-38` and `max-w-16` below are
 * these two numbers.
 */
const PLOT_HEIGHT = 152
const PLOT_WIDTH = 64
const BAR_WIDTH = 13
const BAR_GAP = 4
const BAR_RADIUS = 3

/** Each month starts to grow this long after the one before it. */
const MONTH_DELAY_MS = 40

/** The series in the order they are always drawn, which the legend repeats. */
const SERIES = [
  { id: 'income', fill: 'fill-income', of: (month) => month.income },
  {
    id: 'expenses',
    fill: 'fill-expense-strong',
    of: (month) => month.expenses,
  },
  { id: 'savings', fill: 'fill-primary', of: (month) => month.savings },
  { id: 'unspent', fill: 'fill-unspent', of: unspent },
] as const satisfies readonly {
  id: string
  fill: string
  of: (month: MonthlySummary) => Cents
}[]

type SeriesId = (typeof SERIES)[number]['id']

type MonthlyBarsCardProps = {
  /** Oldest first, from `monthlySummaries` — no month is summed here. */
  months: readonly MonthlySummary[]
}

/**
 * "Renda, despesa e guardou" — four bars a month, side by side
 * (`ui-kit/painel.card.html`). "Guardou + sobrou" is the one that can go below
 * zero, and then hangs from the zero line (`docs/decisions.md`, "The Painel's
 * monthly bars").
 *
 * A screen reader gets the same figures as a table instead of the drawing, and
 * a pointer gets each bar's amount as its tooltip.
 */
export function MonthlyBarsCard({ months }: MonthlyBarsCardProps) {
  const t = useTranslations('dashboard')
  const format = useFormatters()
  const titleId = useId()

  const labels: Record<SeriesId, string> = {
    income: t('totals.income'),
    expenses: t('totals.expenses'),
    savings: t('totals.savings'),
    unspent: t('monthlyBars.unspent'),
  }
  const series = SERIES.map((one) => ({ ...one, label: labels[one.id] }))
  const scale = chartScale(months.flatMap((month) => SERIES.map(({ of }) => of(month))))

  return (
    <ChartCard
      titleId={titleId}
      title={t('monthlyBars.title')}
      subtitle={t('monthlyBars.subtitle', { count: months.length })}
      testId="monthly-bars"
      aside={
        <ul aria-hidden className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
          {series.map(({ id, fill, label }) => (
            <li
              key={id}
              className={cn(
                'flex items-center gap-1.5',
                id === 'unspent' ? 'font-semibold text-foreground' : 'text-foreground-muted',
              )}
            >
              <svg viewBox="0 0 9 9" className="size-2.25">
                <rect width="9" height="9" rx={BAR_RADIUS} className={fill} />
              </svg>
              {label}
            </li>
          ))}
        </ul>
      }
    >
      <div aria-hidden className="flex gap-2">
        <AxisLabels ticks={scale.ticks} className="h-38" />
        <div className="relative min-w-0 flex-1">
          <svg className="absolute inset-x-0 top-0 h-38 w-full overflow-visible">
            {scale.ticks.map((tick) => (
              <line
                key={tick}
                x1="0"
                x2="100%"
                y1={yOf(tick, scale)}
                y2={yOf(tick, scale)}
                shapeRendering="crispEdges"
                // Zero stands out only when there is something under it.
                className={tick === 0 && scale.min < 0 ? 'stroke-border-strong' : 'stroke-border'}
              />
            ))}
          </svg>
          {/* Keyed by its months: another window draws itself in again. */}
          <div
            key={`${months.at(0)?.month}/${months.length}`}
            className={cn('flex wide:gap-2.5', months.length > NAMED_MONTHS ? 'gap-1' : 'gap-2')}
          >
            {months.map((month, index) => (
              <div
                key={month.month}
                className="relative flex min-w-0 flex-1 flex-col items-center gap-2"
              >
                <svg
                  viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
                  preserveAspectRatio="none"
                  className="h-38 w-full max-w-16"
                >
                  <g
                    className="animate-grow-y motion-reduce:animate-none"
                    style={{
                      transformOrigin: `0 ${yOf(0, scale)}px`,
                      animationDelay: `${index * MONTH_DELAY_MS}ms`,
                    }}
                  >
                    {series.map(({ id, fill, of, label }, position) => (
                      <path
                        key={id}
                        d={barPath(position * (BAR_WIDTH + BAR_GAP), of(month), scale)}
                        className={fill}
                        data-testid={`monthly-bar-${id}`}
                      >
                        <title>{`${label}: ${format.currency(of(month))}`}</title>
                      </path>
                    ))}
                  </g>
                </svg>
                <MonthName
                  name={format.monthAbbr(month.month)}
                  index={index}
                  count={months.length}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <MonthsTable titleId={titleId} months={months} series={series} />
    </ChartCard>
  )
}

/** How far down the plot an amount is. */
function yOf(value: number, scale: ChartScale): number {
  return depthOf(value, scale) * PLOT_HEIGHT
}

/**
 * A bar from the zero line to `value`, up or down, rounded at that end only.
 * Never under a pixel, so a month with nothing still shows where its bar is.
 */
function barPath(x: number, value: Cents, scale: ChartScale): string {
  const zero = yOf(0, scale)
  const length = Math.max(1, Math.abs(yOf(value, scale) - zero))
  const direction = value < 0 ? 1 : -1
  const end = zero + direction * length
  const radius = Math.min(BAR_RADIUS, length)
  const shoulder = end - direction * radius
  const right = x + BAR_WIDTH
  return [
    `M${x} ${zero}`,
    `V${shoulder}`,
    `Q${x} ${end} ${x + radius} ${end}`,
    `H${right - radius}`,
    `Q${right} ${end} ${right} ${shoulder}`,
    `V${zero}Z`,
  ].join('')
}
