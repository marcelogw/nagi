/**
 * A goal as the goals screen reads it (`ui-kit/metas.card.html`): what is
 * saved, what is forecast, what is left, and whether the forecast gets there.
 * Pure — the month a status is judged in is passed in, never read from a clock.
 *
 * Progress counts confirmed entries only. The forecast adds the unconfirmed
 * ones dated from the current month up to the deadline; it is the progress
 * bar's lighter band and what "on track" is judged on (`docs/decisions.md`, "A goal is on track when
 * its forecast reaches the target").
 */
import type { Goal, SavingsEntry } from './entities'
import { subtract, sum, ZERO_CENTS, type Cents } from './money'
import { diffMonths, type Month } from './month'

/**
 * `completed` — the user marked it done. `reached` — the target is saved and
 * the goal is still active. `overdue` — the deadline month
 * has passed short of the target. `on-track` — the forecast reaches the
 * target — by the deadline, when there is one. `behind` — it does not.
 */
export type GoalStatus = 'completed' | 'reached' | 'overdue' | 'on-track' | 'behind'

function amountsOf(entries: SavingsEntry[]): Cents[] {
  return entries.map((entry) => entry.amount)
}

/** What has actually been set aside for the goal: its confirmed entries. */
export function confirmedTotal(goal: Goal, entries: SavingsEntry[]): Cents {
  return sum(amountsOf(entries.filter((entry) => entry.goalId === goal.id && entry.confirmed)))
}

/**
 * The confirmed total plus the goal's unconfirmed entries from `month` up to
 * its deadline — with no deadline, from `month` on. An unconfirmed entry past
 * the deadline arrives too late to count; one in a month already past was
 * planned and never moved, so it no longer counts either (`docs/decisions.md`,
 * "A forecast in a past month no longer counts").
 */
export function forecastTotal(goal: Goal, entries: SavingsEntry[], month: Month): Cents {
  const forecast = entries.filter(
    (entry) =>
      entry.goalId === goal.id &&
      !entry.confirmed &&
      diffMonths(month, entry.month) >= 0 &&
      (goal.deadline === undefined || diffMonths(entry.month, goal.deadline) >= 0),
  )
  return sum([confirmedTotal(goal, entries), ...amountsOf(forecast)])
}

/** What is still missing from the target. Never negative: saving past it leaves nothing missing. */
export function remainingAmount(goal: Goal, entries: SavingsEntry[]): Cents {
  const remaining = subtract(goal.targetAmount, confirmedTotal(goal, entries))
  return remaining > 0 ? remaining : ZERO_CENTS
}

/**
 * `amount` as a share of the target, from 0 to 1. A target of zero has
 * nothing left to save, so it reads as full — the same answer `goalStatus`
 * gives it (`reached`), and never a division by zero.
 */
function shareOfTarget(goal: Goal, amount: Cents): number {
  if (goal.targetAmount <= 0) return 1
  return Math.min(1, Math.max(0, amount / goal.targetAmount))
}

/** The solid fill: the confirmed total as a share of the target, 0 to 1. */
export function progress(goal: Goal, entries: SavingsEntry[]): number {
  return shareOfTarget(goal, confirmedTotal(goal, entries))
}

/** The lighter band under the fill: the forecast as a share of the target, 0 to 1. */
export function forecastProgress(goal: Goal, entries: SavingsEntry[], month: Month): number {
  return shareOfTarget(goal, forecastTotal(goal, entries, month))
}

/**
 * The months left to save in, counted from `month` to the deadline as the
 * design counts them (`mesesAte`): July to December is five. A deadline in
 * `month` itself still leaves this month, so it is one, never zero. `null`
 * without a deadline, or once it has passed.
 */
export function monthsLeft(goal: Goal, month: Month): number | null {
  if (goal.deadline === undefined) return null
  const months = diffMonths(month, goal.deadline)
  if (months < 0) return null
  return Math.max(1, months)
}

/**
 * How much to set aside each month to reach the target by the deadline —
 * "Guarde R$ X/mês por N meses". Rounded up to the cent, so saving it every
 * month never falls short. `null` when the goal is completed, has no
 * deadline, is past it, or misses nothing.
 */
export function monthlyNeed(goal: Goal, entries: SavingsEntry[], month: Month): Cents | null {
  if (goal.status === 'completed') return null
  const months = monthsLeft(goal, month)
  const remaining = remainingAmount(goal, entries)
  if (months === null || remaining === 0) return null
  return Math.ceil(remaining / months) as Cents
}

/** The goal's status in `month` — normally the current month. See `GoalStatus`. */
export function goalStatus(goal: Goal, entries: SavingsEntry[], month: Month): GoalStatus {
  if (goal.status === 'completed') return 'completed'
  if (confirmedTotal(goal, entries) >= goal.targetAmount) return 'reached'
  if (goal.deadline !== undefined && diffMonths(month, goal.deadline) < 0) return 'overdue'
  return forecastTotal(goal, entries, month) >= goal.targetAmount ? 'on-track' : 'behind'
}
