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
import type { Timestamp } from './date'
import type { Goal, SavingsEntry } from './entities'
import { NotFoundError } from './errors'
import type { Uuid } from './ids'
import type { EntriesByMonth } from './ledger'
import { isCents, subtract, sum, ZERO_CENTS, type Cents } from './money'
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

// --------------------------------------------------------------------- CRUD

/** Thrown when a goal's target is not a positive amount of cents. */
export class InvalidGoalTargetError extends Error {
  constructor(amount: unknown) {
    super(`A goal's target must be more than zero cents: ${String(amount)}`)
    this.name = 'InvalidGoalTargetError'
  }
}

/** Thrown when a goal is given a deadline in a month already past. */
export class PastGoalDeadlineError extends Error {
  constructor(deadline: Month, month: Month) {
    super(`A goal's deadline cannot be before ${month}: ${deadline}`)
    this.name = 'PastGoalDeadlineError'
  }
}

/** Thrown when no goal has the id an action names. */
export class GoalNotFoundError extends NotFoundError {
  constructor(id: Uuid) {
    super(`Goal not found: ${id}`)
    this.name = 'GoalNotFoundError'
  }
}

/** What the goal form supplies. Status, completion and creation time are the domain's. */
export type GoalDraft = Pick<Goal, 'name' | 'icon' | 'color' | 'targetAmount' | 'deadline'>

/** What an edit may change. `deadline: undefined` takes the deadline away. */
export type GoalChanges = Partial<GoalDraft>

/** The keys an edit may touch — checked at runtime too, since a whole `Goal` type-checks as changes. */
const GOAL_DRAFT_KEYS: ReadonlySet<string> = new Set<keyof GoalDraft>([
  'name',
  'icon',
  'color',
  'targetAmount',
  'deadline',
])

/** The goal `id`, or `GoalNotFoundError`. */
export function requireGoal(goals: readonly Goal[], id: Uuid): Goal {
  const goal = goals.find((g) => g.id === id)
  if (goal === undefined) throw new GoalNotFoundError(id)
  return goal
}

function assertTarget(amount: unknown): void {
  if (!isCents(amount) || amount <= 0) throw new InvalidGoalTargetError(amount)
}

function assertDeadline(deadline: Month | undefined, month: Month): void {
  if (deadline !== undefined && diffMonths(month, deadline) < 0) {
    throw new PastGoalDeadlineError(deadline, month)
  }
}

/**
 * A new, active goal. Its target is more than zero and its deadline, when
 * there is one, is `month` or later — `month` being the current month, so a
 * goal due this month can still be set up.
 */
export function newGoal(draft: GoalDraft, id: Uuid, createdAt: Timestamp, month: Month): Goal {
  assertTarget(draft.targetAmount)
  assertDeadline(draft.deadline, month)
  // Named fields, not a spread: a whole goal passed as a draft type-checks,
  // and its status or completion time would land on the new one.
  const { name, icon, color, targetAmount, deadline } = draft
  return {
    id,
    name,
    icon,
    color,
    targetAmount,
    ...(deadline === undefined ? {} : { deadline }),
    status: 'active',
    createdAt,
  }
}

/**
 * `goal` with `changes` applied. A deadline is checked against `month` only
 * when it changes: a goal already past its deadline can still be renamed
 * without being moved. A required field set to `undefined` keeps its value;
 * a key outside the draft (`id`, `status`, …) is ignored.
 */
export function editGoal(goal: Goal, changes: GoalChanges, month: Month): Goal {
  if (changes.targetAmount !== undefined) assertTarget(changes.targetAmount)
  if (changes.deadline !== goal.deadline) assertDeadline(changes.deadline, month)
  const next: Goal = { ...goal }
  for (const [key, value] of Object.entries(changes)) {
    if (!GOAL_DRAFT_KEYS.has(key)) continue
    if (value !== undefined) Object.assign(next, { [key]: value })
    else if (key === 'deadline') delete next.deadline
  }
  return next
}

/** `goal` marked done at `at`. Completing a completed goal keeps when it was first completed. */
export function completeGoal(goal: Goal, at: Timestamp): Goal {
  if (goal.status === 'completed') return goal
  return { ...goal, status: 'completed', completedAt: at }
}

/** `goal` active again, with no completion time. */
export function reactivateGoal(goal: Goal): Goal {
  const { completedAt: _completedAt, ...rest } = goal
  return { ...rest, status: 'active' }
}

/**
 * Every savings entry set aside for `goalId` with the link taken off — what
 * deleting the goal does to them. The entries stay: the money was still saved.
 * With no entry linked, `byMonth` itself comes back, so a caller can skip the write.
 */
export function unlinkGoal(
  byMonth: EntriesByMonth<SavingsEntry>,
  goalId: Uuid,
): EntriesByMonth<SavingsEntry> {
  let changed = false
  const next: EntriesByMonth<SavingsEntry> = {}
  for (const [month, entries] of Object.entries(byMonth) as [Month, SavingsEntry[]][]) {
    if (!entries.some((entry) => entry.goalId === goalId)) {
      next[month] = entries
      continue
    }
    changed = true
    next[month] = entries.map((entry) => {
      if (entry.goalId !== goalId) return entry
      const { goalId: _goalId, ...rest } = entry
      return rest
    })
  }
  return changed ? next : byMonth
}
