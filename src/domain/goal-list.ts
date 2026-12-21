/**
 * The goals screen's list (`ui-kit/metas.card.html`): which goals a filter
 * keeps, the order a sort puts them in, and the summary above them. Pure —
 * the month is passed in, and names are compared by a collator the caller
 * builds for its locale.
 */
import type { Goal, SavingsEntry } from './entities'
import {
  confirmedTotal,
  forecastProgress,
  forecastTotal,
  goalStatus,
  monthlyNeed,
  monthsLeft,
  progress,
  remainingAmount,
  type GoalStatus,
} from './goals'
import { sum, type Cents } from './money'
import { diffMonths, type Month } from './month'

/** The header's filter: every goal, the ones still being saved for, the ones done. */
export type GoalFilter = 'all' | 'in-progress' | 'done'

export const GOAL_FILTERS: readonly GoalFilter[] = ['all', 'in-progress', 'done']

/** The sort menu, in the order the mockup lists it. */
export type GoalSort = 'deadline' | 'progress' | 'remaining' | 'target' | 'name'

export const GOAL_SORTS: readonly GoalSort[] = [
  'deadline',
  'progress',
  'remaining',
  'target',
  'name',
]

/**
 * Done is the mockup's "Concluídas": the target is saved (`reached`) or the
 * goal was marked done (`completed`). Both draw the coral goal-reached seal.
 */
export function isDone(status: GoalStatus): boolean {
  return status === 'completed' || status === 'reached'
}

export function filterGoals(
  goals: readonly Goal[],
  entries: SavingsEntry[],
  month: Month,
  filter: GoalFilter,
): Goal[] {
  if (filter === 'all') return [...goals]
  const wantDone = filter === 'done'
  return goals.filter((goal) => isDone(goalStatus(goal, entries, month)) === wantDone)
}

/**
 * `goals` in `sort` order, as a new array. Deadline puts the nearest first —
 * one already past before any to come — and goals without one last; between
 * two on the same footing, the one missing more comes first, as the mockup
 * breaks the tie. Name compares with `compareNames`, the locale's collator.
 */
export function sortGoals(
  goals: readonly Goal[],
  entries: SavingsEntry[],
  month: Month,
  sort: GoalSort,
  compareNames: (a: string, b: string) => number,
): Goal[] {
  const remaining = (goal: Goal) => remainingAmount(goal, entries)
  const share = (goal: Goal) => progress(goal, entries)
  const monthsTo = (goal: Goal) =>
    goal.deadline === undefined ? Number.POSITIVE_INFINITY : diffMonths(month, goal.deadline)

  const compare: Record<GoalSort, (a: Goal, b: Goal) => number> = {
    deadline: (a, b) => {
      const byDeadline = monthsTo(a) - monthsTo(b)
      // Infinity − Infinity is NaN: two goals without a deadline tie here.
      if (byDeadline !== 0 && !Number.isNaN(byDeadline)) return byDeadline
      return remaining(b) - remaining(a)
    },
    progress: (a, b) => share(b) - share(a),
    remaining: (a, b) => remaining(a) - remaining(b),
    target: (a, b) => b.targetAmount - a.targetAmount,
    name: (a, b) => compareNames(a.name, b.name),
  }
  return goals.toSorted(compare[sort])
}

/** The goal's confirmed entries dated in `month`, added up — the card's "this month" chip. */
export function savedInMonth(goal: Goal, entries: SavingsEntry[], month: Month): Cents {
  return sum(
    entries
      .filter((entry) => entry.goalId === goal.id && entry.confirmed && entry.month === month)
      .map((entry) => entry.amount),
  )
}

/** The summary card over the list. It counts every goal, whatever the filter shows. */
export type GoalsSummary = {
  /** Confirmed money across every goal. */
  saved: Cents
  /** Every goal's target, added up. */
  target: Cents
  /** Confirmed money set aside for a goal in the month. */
  savedThisMonth: Cents
  /** Goals done — reached or completed. */
  done: number
  count: number
}

export function goalsSummary(
  goals: readonly Goal[],
  entries: SavingsEntry[],
  month: Month,
): GoalsSummary {
  return {
    saved: sum(goals.map((goal) => confirmedTotal(goal, entries))),
    target: sum(goals.map((goal) => goal.targetAmount)),
    savedThisMonth: sum(goals.map((goal) => savedInMonth(goal, entries, month))),
    done: goals.filter((goal) => isDone(goalStatus(goal, entries, month))).length,
    count: goals.length,
  }
}

/**
 * An amount against a target as the whole percent a screen prints, rounded
 * down: a goal one cent short reads 99%, never a 100% it has not reached.
 * Worked out in integer cents — `share * 100` on a float reads 29% as 28.
 * A target of nothing is full, as `progress` reads it.
 */
export function wholePercent(amount: Cents, target: Cents): number {
  if (target <= 0) return 100
  const percent = Math.floor((amount * 100) / target)
  return Math.min(100, Math.max(0, percent))
}

/** Everything a goal's card or row draws, worked out once. */
export type GoalView = {
  status: GoalStatus
  /** Reached or completed — out of the "in progress" filter, no "Save". */
  done: boolean
  /**
   * What is saved meets the target — the coral seal. A goal can be completed
   * short of it, and then it is done without the seal.
   */
  reachedTarget: boolean
  saved: Cents
  forecast: Cents
  remaining: Cents
  /** The fill, 0 to 1. */
  share: number
  /** The band, 0 to 1. */
  forecastShare: number
  /** `share` as the whole percent printed — rounded down. */
  percent: number
  forecastPercent: number
  savedThisMonth: Cents
  monthsLeft: number | null
  monthlyNeed: Cents | null
}

export function describeGoal(goal: Goal, entries: SavingsEntry[], month: Month): GoalView {
  const status = goalStatus(goal, entries, month)
  const share = progress(goal, entries)
  const forecastShare = forecastProgress(goal, entries, month)
  const saved = confirmedTotal(goal, entries)
  const forecast = forecastTotal(goal, entries, month)
  return {
    status,
    done: isDone(status),
    reachedTarget: saved >= goal.targetAmount,
    saved,
    forecast,
    remaining: remainingAmount(goal, entries),
    share,
    forecastShare,
    percent: wholePercent(saved, goal.targetAmount),
    forecastPercent: wholePercent(forecast, goal.targetAmount),
    savedThisMonth: savedInMonth(goal, entries, month),
    monthsLeft: monthsLeft(goal, month),
    monthlyNeed: monthlyNeed(goal, entries, month),
  }
}
