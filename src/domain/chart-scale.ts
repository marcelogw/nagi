import type { Cents } from './money'

/** The scale of a chart's money axis. Zero is always one of the `ticks`. */
export type ChartScale = {
  min: Cents
  max: Cents
  /** Evenly spaced, `min` first and `max` last. */
  ticks: Cents[]
}

/** How many steps an axis is cut into, at most; one more when it crosses zero. */
const AXIS_STEPS = 4

/** The round numbers a step can be, times a power of ten. */
const ROUND_STEPS = [1, 2, 2.5, 5]

/** The smallest step: one whole unit of the currency. */
const SMALLEST_STEP = 100

/** The first round step that is at least `size`. */
function roundStep(size: number): number {
  for (let magnitude = SMALLEST_STEP; ; magnitude *= 10) {
    const step = ROUND_STEPS.find((round) => round * magnitude >= size)
    if (step !== undefined) return step * magnitude
  }
}

/**
 * An axis that holds every one of `values`, from zero to a round number just
 * past the largest, and below zero only when a value is. With nothing but
 * zeros it is one step tall, so there is always a height to divide by.
 */
export function chartScale(values: readonly Cents[]): ChartScale {
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const step = roundStep((high - low) / AXIS_STEPS)
  const below = Math.ceil(-low / step)
  const above = Math.max(Math.ceil(high / step), below === 0 ? 1 : 0)
  const ticks = Array.from(
    { length: below + above + 1 },
    (_, index) => ((index - below) * step) as Cents,
  )
  return { min: ticks[0]!, max: ticks.at(-1)!, ticks }
}

/** How far down the axis an amount is: 0 at `max`, 1 at `min`. */
export function depthOf(value: number, { min, max }: ChartScale): number {
  return (max - value) / (max - min)
}
