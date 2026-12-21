import { describe, expect, it } from 'vitest'
import type { Cents } from './money'
import type { Month } from './month'
import {
  deadlineMonthChoices,
  deadlineOf,
  GOAL_DEFAULT_ICON,
  goalFormValuesOf,
  validateGoalForm,
  type GoalFormValues,
} from './goal-form'
import { makeGoal } from './testing/fixtures'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const JULY = m('2026-07')

function valid(overrides: Partial<GoalFormValues> = {}): GoalFormValues {
  return {
    name: 'Trip',
    icon: 'plane',
    target: { status: 'valid', cents: cents(900000) },
    hasDeadline: true,
    deadlineMonth: m('2026-12'),
    deadlineYear: '2026',
    ...overrides,
  }
}

describe('goalFormValuesOf', () => {
  it('starts a new goal blank, with the target icon and a December deadline', () => {
    expect(goalFormValuesOf(undefined, JULY)).toEqual({
      name: '',
      icon: GOAL_DEFAULT_ICON,
      target: { status: 'empty' },
      hasDeadline: true,
      deadlineMonth: m('2026-12'),
      deadlineYear: '2026',
    })
  })

  it("reads an existing goal's fields", () => {
    const goal = makeGoal({
      name: 'Car',
      icon: 'car',
      targetAmount: cents(4000000),
      deadline: m('2027-06'),
    })
    expect(goalFormValuesOf(goal, JULY)).toEqual({
      name: 'Car',
      icon: 'car',
      target: { status: 'valid', cents: cents(4000000) },
      hasDeadline: true,
      deadlineMonth: m('2027-06'),
      deadlineYear: '2027',
    })
  })

  it('ticks "no deadline" for a goal without one, keeping December ready behind it', () => {
    const goal = makeGoal({ deadline: undefined })
    const values = goalFormValuesOf(goal, JULY)
    expect(values.hasDeadline).toBe(false)
    expect(values.deadlineMonth).toBe(m('2026-12'))
  })
})

describe('deadlineOf', () => {
  it('joins the selected month to the typed year', () => {
    expect(deadlineOf(valid({ deadlineMonth: m('2026-03'), deadlineYear: '2028' }))).toBe(
      m('2028-03'),
    )
  })

  it('is undefined with "no deadline" ticked, whatever the year says', () => {
    expect(deadlineOf(valid({ hasDeadline: false, deadlineYear: 'x' }))).toBeUndefined()
  })

  it.each(['', '26', '20266', 'abcd'])('is null for the year %j', (year) => {
    expect(deadlineOf(valid({ deadlineYear: year }))).toBeNull()
  })
})

describe('deadlineMonthChoices', () => {
  it("offers January to December of the selected month's year", () => {
    const choices = deadlineMonthChoices(valid({ deadlineMonth: m('2027-04') }))
    expect(choices).toHaveLength(12)
    expect(choices[0]).toBe(m('2027-01'))
    expect(choices[11]).toBe(m('2027-12'))
  })
})

describe('validateGoalForm', () => {
  it('saves a trimmed name, the icon, the target and the deadline', () => {
    expect(validateGoalForm(valid({ name: '  Trip  ' }), JULY)).toEqual({
      ok: true,
      draft: {
        name: 'Trip',
        icon: 'plane',
        targetAmount: cents(900000),
        deadline: m('2026-12'),
      },
    })
  })

  it('saves no deadline when "no deadline" is ticked', () => {
    const result = validateGoalForm(valid({ hasDeadline: false }), JULY)
    expect(result.ok && result.draft.deadline).toBeUndefined()
  })

  it('takes a deadline in the current month', () => {
    expect(validateGoalForm(valid({ deadlineMonth: JULY }), JULY).ok).toBe(true)
  })

  it.each([
    [{ name: '   ' }, { name: 'required' }],
    [{ target: { status: 'empty' } }, { target: 'required' }],
    [{ target: { status: 'invalid' } }, { target: 'unreadable' }],
    [{ target: { status: 'valid', cents: 0 } }, { target: 'notPositive' }],
    [{ deadlineYear: '20x6' }, { deadline: 'yearUnreadable' }],
    [{ deadlineMonth: m('2026-06') }, { deadline: 'past' }],
    [{ deadlineMonth: m('2025-12'), deadlineYear: '2025' }, { deadline: 'past' }],
  ] as [Partial<GoalFormValues>, object][])('refuses %j', (overrides, errors) => {
    expect(validateGoalForm(valid(overrides), JULY)).toEqual({ ok: false, errors })
  })

  it('reports every field in error at once', () => {
    const result = validateGoalForm(
      valid({ name: '', target: { status: 'empty' }, deadlineYear: '' }),
      JULY,
    )
    expect(result).toEqual({
      ok: false,
      errors: { name: 'required', target: 'required', deadline: 'yearUnreadable' },
    })
  })

  it('keeps a past deadline the goal already has, so it can be renamed without moving', () => {
    const goal = makeGoal({ deadline: m('2026-03') })
    const values = { ...goalFormValuesOf(goal, JULY), name: 'Renamed' }
    expect(validateGoalForm(values, JULY, goal).ok).toBe(true)
  })

  it('refuses moving a goal to another past month', () => {
    const goal = makeGoal({ deadline: m('2026-03') })
    const values = { ...goalFormValuesOf(goal, JULY), deadlineMonth: m('2026-04') }
    expect(validateGoalForm(values, JULY, goal)).toEqual({
      ok: false,
      errors: { deadline: 'past' },
    })
  })
})
