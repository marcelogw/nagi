/**
 * The goal form (`ui-kit/metas.card.html`, `openModal`): what it holds while
 * it is being filled in, and what it saves. Pure — the current month is
 * passed in, never read from a clock.
 *
 * The form draws no colour: `Goal.color` is not on screen anywhere in the
 * design, so a new goal gets `GOAL_DEFAULT_COLOR` and an edit leaves the
 * stored one alone (`docs/decisions.md`, "The goal form").
 */
import type { Goal, HexColor } from './entities'
import type { GoalDraft } from './goals'
import type { ParsedAmount } from './money'
import { diffMonths, isMonth, monthsOfYear, type Month } from './month'

/** The colour a new goal is stored with — the category palette's blue, nearest the brand's. */
export const GOAL_DEFAULT_COLOR: HexColor = 'oklch(0.62 0.10 250)'

/** The icon a new goal starts with — the goals destination's own glyph. */
export const GOAL_DEFAULT_ICON = 'target'

/** A four-digit year, as the deadline's year field takes it. */
const YEAR_PATTERN = /^\d{4}$/

export type GoalFormValues = {
  name: string
  icon: string
  target: ParsedAmount
  /** "Sem prazo" unticked. */
  hasDeadline: boolean
  /** The deadline's month — a `Month` so the select can name it; its year is `deadlineYear`'s. */
  deadlineMonth: Month
  /** The deadline's year as typed. */
  deadlineYear: string
}

export type GoalFormErrors = {
  name?: 'required'
  target?: 'required' | 'unreadable' | 'notPositive'
  deadline?: 'yearUnreadable' | 'past'
}

export type GoalFormResult =
  { ok: true; draft: Omit<GoalDraft, 'color'> } | { ok: false; errors: GoalFormErrors }

/**
 * The form's values for `goal`, or for a new goal: no name, no target, the
 * deadline ticked on at December of `month`'s year — the mockup's default. A
 * goal without a deadline keeps December ready behind "Sem prazo".
 */
export function goalFormValuesOf(goal: Goal | undefined, month: Month): GoalFormValues {
  const december = monthsOfYear(month).at(-1) as Month
  const deadline = goal?.deadline ?? december
  return {
    name: goal?.name ?? '',
    icon: goal?.icon ?? GOAL_DEFAULT_ICON,
    target:
      goal === undefined ? { status: 'empty' } : { status: 'valid', cents: goal.targetAmount },
    hasDeadline: goal === undefined || goal.deadline !== undefined,
    deadlineMonth: deadline,
    deadlineYear: deadline.slice(0, 4),
  }
}

/** January to December, for the month select — of the selected month's year, which only names them. */
export function deadlineMonthChoices(values: GoalFormValues): Month[] {
  return monthsOfYear(values.deadlineMonth)
}

/**
 * The deadline the values name, `undefined` with "Sem prazo" ticked, or
 * `null` when the year is not one.
 */
export function deadlineOf(values: GoalFormValues): Month | undefined | null {
  if (!values.hasDeadline) return undefined
  const year = values.deadlineYear.trim()
  if (!YEAR_PATTERN.test(year)) return null
  const month = `${year}-${values.deadlineMonth.slice(5, 7)}`
  return isMonth(month) ? month : null
}

/**
 * The goal the form saves, or every field that is wrong with it. A deadline
 * before `month` is refused — except the one `original` already has, so a
 * goal past its deadline can still be renamed without being moved
 * (`editGoal` holds the same rule).
 */
export function validateGoalForm(
  values: GoalFormValues,
  month: Month,
  original?: Goal,
): GoalFormResult {
  const errors: GoalFormErrors = {}
  const name = values.name.trim()
  if (name === '') errors.name = 'required'

  const { target } = values
  if (target.status === 'empty') errors.target = 'required'
  else if (target.status === 'invalid') errors.target = 'unreadable'
  else if (target.cents <= 0) errors.target = 'notPositive'

  const deadline = deadlineOf(values)
  if (deadline === null) errors.deadline = 'yearUnreadable'
  else if (
    deadline !== undefined &&
    deadline !== original?.deadline &&
    diffMonths(month, deadline) < 0
  ) {
    errors.deadline = 'past'
  }

  if (target.status !== 'valid' || deadline === null || Object.keys(errors).length > 0) {
    return { ok: false, errors }
  }
  return { ok: true, draft: { name, icon: values.icon, targetAmount: target.cents, deadline } }
}
