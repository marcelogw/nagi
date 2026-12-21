import { cn } from '@/lib/utils'

type GoalProgressBarProps = {
  /** The confirmed share of the target, 0 to 1 — the solid fill. */
  share: number
  /** The forecast share, 0 to 1 — the lighter band under the fill. Left out, there is no band. */
  forecastShare?: number
  /** The target is saved: the fill is coral and full, the goal-reached seal (coral use #2). */
  reached?: boolean
  /** `card` 12px, `summary` 10px, `row` 8px — the three heights `metas.card.html` draws. */
  size: 'card' | 'summary' | 'row'
  label: string
  /** The whole percent `aria-valuenow` announces. */
  percent: number
  /** What a screen reader reads instead of the bare percent — the forecast, when there is one. */
  valueText?: string
}

const HEIGHT: Record<GoalProgressBarProps['size'], string> = {
  card: 'h-3',
  summary: 'h-2.5',
  row: 'h-2',
}

/**
 * A goal's progress: a solid fill for what is saved over a lighter band for
 * what is forecast up to the deadline (`metas.card.html`). Both draw in from
 * the leading edge over `--duration-slower` — data that grows — and simply sit
 * there under reduced motion.
 *
 * The widths are user data, so they are the one inline style here.
 */
export function GoalProgressBar({
  share,
  forecastShare,
  reached = false,
  size,
  label,
  percent,
  valueText,
}: GoalProgressBarProps) {
  const layer =
    'absolute inset-y-0 left-0 origin-left animate-grow-x rounded-full motion-reduce:animate-none'

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={reached ? 100 : percent}
      aria-valuetext={valueText}
      className={cn('relative overflow-hidden rounded-full bg-surface-muted', HEIGHT[size])}
    >
      {reached ? (
        <div className={cn(layer, 'w-full bg-accent-coral')} />
      ) : (
        <>
          {forecastShare !== undefined ? (
            <div
              data-testid="goal-forecast-band"
              className={cn(layer, 'rounded-none bg-primary-forecast')}
              style={{ width: `${forecastShare * 100}%` }}
            />
          ) : null}
          <div className={cn(layer, 'bg-primary')} style={{ width: `${share * 100}%` }} />
        </>
      )}
    </div>
  )
}
