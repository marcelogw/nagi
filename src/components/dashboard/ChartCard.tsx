import type { ReactNode } from 'react'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'

type ChartCardProps = {
  /** The title's id, which also names the chart's table. */
  titleId: string
  title: string
  subtitle: string
  /** What stands across from the title: a legend, or the card's own control. */
  aside: ReactNode
  testId: string
  children: ReactNode
}

/** The frame every chart of the Painel is drawn in (`ui-kit/painel.card.html`). */
export function ChartCard({ titleId, title, subtitle, aside, testId, children }: ChartCardProps) {
  return (
    <section
      aria-labelledby={titleId}
      data-testid={testId}
      className="relative flex min-w-0 flex-col gap-3.5 rounded-lg border border-border bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-col gap-3 wide:flex-row wide:items-start wide:justify-between">
        <div className="flex flex-col gap-0.5">
          <h3 id={titleId} className="font-heading text-subhead font-bold text-foreground">
            {title}
          </h3>
          <p className="text-caption text-foreground-muted">{subtitle}</p>
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}

type AxisLabelsProps = {
  /** The amounts to name, lowest first. */
  ticks: readonly Cents[]
  /** The height utility of the plot beside it. */
  className: string
}

/** The money axis: one label per grid line, evenly spaced from the bottom up. */
export function AxisLabels({ ticks, className }: AxisLabelsProps) {
  const format = useFormatters()
  return (
    <div
      className={cn(
        'numeric flex shrink-0 flex-col-reverse justify-between text-right text-caption text-foreground-subtle',
        className,
      )}
    >
      {ticks.map((tick) => (
        // No height of its own, so its middle sits on the grid line.
        <span key={tick} className="flex h-0 items-center justify-end whitespace-nowrap">
          {format.amountCompact(tick)}
        </span>
      ))}
    </div>
  )
}

/** The most months a phone has room to name; past it, every other one is. */
export const NAMED_MONTHS = 6

type MonthNameProps = {
  name: string
  /** Its place among the `count` months, oldest first. */
  index: number
  count: number
}

/** A month under a chart. On a phone every other one is hidden past six, never the last. */
export function MonthName({ name, index, count }: MonthNameProps) {
  return (
    <span
      className={cn(
        'text-caption whitespace-nowrap text-foreground-muted capitalize',
        count > NAMED_MONTHS && (count - index) % 2 === 0 && 'invisible wide:visible',
      )}
    >
      {name}
    </span>
  )
}
