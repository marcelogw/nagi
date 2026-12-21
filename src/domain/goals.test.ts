import { describe, expect, it } from 'vitest'
import type { Timestamp } from './date'
import type { Uuid } from './ids'
import type { Cents } from './money'
import type { Month } from './month'
import {
  confirmedTotal,
  forecastProgress,
  forecastTotal,
  goalStatus,
  monthlyNeed,
  monthsLeft,
  progress,
  remainingAmount,
} from './goals'
import { makeGoal, makeSavingsEntry } from './testing/fixtures'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents

const goal = makeGoal({ targetAmount: cents(1200000), deadline: m('2026-12') })

let next = 0
/** A savings entry toward `goal`, in `month`, confirmed unless said otherwise. */
function saved(amount: number, month: string, confirmed = true, goalId: Uuid = goal.id) {
  next += 1
  return makeSavingsEntry({
    id: `savings-${next}` as Uuid,
    goalId,
    month: m(month),
    amount: cents(amount),
    confirmed,
  })
}

describe('confirmedTotal', () => {
  it("sums the goal's confirmed entries only", () => {
    const entries = [
      saved(300000, '2026-05'),
      saved(200000, '2026-06'),
      saved(100000, '2026-07', false),
      saved(900000, '2026-06', true, 'goal-2' as Uuid),
      makeSavingsEntry({ id: 'no-goal' as Uuid, amount: cents(5000) }),
    ]
    expect(confirmedTotal(goal, entries)).toBe(500000)
  })

  it('is zero with no entries', () => {
    expect(confirmedTotal(goal, [])).toBe(0)
  })
})

describe('forecastTotal', () => {
  it('adds the unconfirmed entries up to the deadline, its own month included', () => {
    const entries = [
      saved(300000, '2026-05'),
      saved(100000, '2026-11', false),
      saved(100000, '2026-12', false),
      saved(100000, '2027-01', false),
    ]
    expect(forecastTotal(goal, entries, m('2026-07'))).toBe(500000)
  })

  it('leaves out unconfirmed entries from months already past — planned, never moved', () => {
    const entries = [
      saved(300000, '2026-05'),
      saved(100000, '2026-06', false),
      saved(100000, '2026-07', false),
    ]
    expect(forecastTotal(goal, entries, m('2026-07'))).toBe(400000)
  })

  it('adds every unconfirmed entry from the month on when the goal has no deadline', () => {
    const open = makeGoal({ deadline: undefined })
    const entries = [
      saved(100000, '2026-05'),
      saved(100000, '2026-06', false),
      saved(100000, '2031-01', false),
    ]
    expect(forecastTotal(open, entries, m('2026-07'))).toBe(200000)
  })
})

describe('remainingAmount', () => {
  it('is the target less what is confirmed', () => {
    expect(remainingAmount(goal, [saved(200000, '2026-05')])).toBe(1000000)
  })

  it('is never negative once the target is passed', () => {
    expect(remainingAmount(goal, [saved(1500000, '2026-05')])).toBe(0)
  })
})

describe('progress and forecastProgress', () => {
  it('are shares of the target from confirmed and forecast totals', () => {
    const entries = [saved(300000, '2026-05'), saved(300000, '2026-10', false)]
    expect(progress(goal, entries)).toBe(0.25)
    expect(forecastProgress(goal, entries, m('2026-07'))).toBe(0.5)
  })

  it('stop at 1 past the target', () => {
    expect(progress(goal, [saved(2400000, '2026-05')])).toBe(1)
  })

  it('read as full for a target of zero, never dividing by it', () => {
    const nothing = makeGoal({ targetAmount: cents(0) })
    expect(progress(nothing, [])).toBe(1)
    expect(forecastProgress(nothing, [], m('2026-07'))).toBe(1)
  })
})

describe('monthsLeft', () => {
  it('counts from the month to the deadline as the design does', () => {
    expect(monthsLeft(goal, m('2026-07'))).toBe(5)
  })

  it('is one when the deadline is this month or the next', () => {
    expect(monthsLeft(goal, m('2026-12'))).toBe(1)
    expect(monthsLeft(goal, m('2026-11'))).toBe(1)
    expect(monthsLeft(goal, m('2026-10'))).toBe(2)
  })

  it('is null without a deadline or once it has passed', () => {
    expect(monthsLeft(makeGoal({ deadline: undefined }), m('2026-07'))).toBeNull()
    expect(monthsLeft(goal, m('2027-01'))).toBeNull()
  })
})

describe('monthlyNeed', () => {
  it('spreads what is missing over the months left', () => {
    expect(monthlyNeed(goal, [saved(200000, '2026-05')], m('2026-07'))).toBe(200000)
  })

  it('rounds up to the cent, so saving it every month never falls short', () => {
    const odd = makeGoal({ targetAmount: cents(1000), deadline: m('2026-10') })
    expect(monthlyNeed(odd, [], m('2026-07'))).toBe(334)
  })

  it('asks for everything missing when the deadline is this month', () => {
    expect(monthlyNeed(goal, [saved(200000, '2026-05')], m('2026-12'))).toBe(1000000)
  })

  it('is null for a completed goal, whatever is missing', () => {
    const done = makeGoal({
      status: 'completed',
      completedAt: '2026-07-01T12:00:00.000Z' as Timestamp,
      deadline: m('2026-12'),
    })
    expect(monthlyNeed(done, [], m('2026-07'))).toBeNull()
  })

  it('is null without a deadline, past it, or with nothing missing', () => {
    expect(monthlyNeed(makeGoal({ deadline: undefined }), [], m('2026-07'))).toBeNull()
    expect(monthlyNeed(goal, [], m('2027-01'))).toBeNull()
    expect(monthlyNeed(goal, [saved(1200000, '2026-05')], m('2026-07'))).toBeNull()
  })
})

describe('goalStatus', () => {
  const july = m('2026-07')

  it('is completed when the user marked it, whatever was saved', () => {
    const done = makeGoal({
      status: 'completed',
      completedAt: '2026-07-01T12:00:00.000Z' as Timestamp,
      deadline: m('2026-03'),
    })
    expect(goalStatus(done, [], july)).toBe('completed')
  })

  it('is reached when the confirmed total meets the target on an active goal', () => {
    expect(goalStatus(goal, [saved(1200000, '2026-05')], july)).toBe('reached')
  })

  it('is reached, not overdue, when the target was met and the deadline has passed', () => {
    const late = makeGoal({ deadline: m('2026-03') })
    expect(goalStatus(late, [saved(1200000, '2026-02')], july)).toBe('reached')
  })

  it('is reached for a target of zero', () => {
    expect(goalStatus(makeGoal({ targetAmount: cents(0) }), [], july)).toBe('reached')
  })

  it('is overdue once the deadline month has passed short of the target', () => {
    const late = makeGoal({ deadline: m('2026-06') })
    expect(goalStatus(late, [saved(100000, '2026-05')], july)).toBe('overdue')
  })

  it('is on track when the forecast reaches the target by the deadline', () => {
    const entries = [saved(600000, '2026-05'), saved(600000, '2026-11', false)]
    expect(goalStatus(goal, entries, july)).toBe('on-track')
  })

  it('is behind when only a stale, never-confirmed entry would have reached the target', () => {
    const entries = [saved(600000, '2026-05'), saved(600000, '2026-06', false)]
    expect(goalStatus(goal, entries, july)).toBe('behind')
  })

  it('is behind when the forecast falls short', () => {
    const entries = [saved(600000, '2026-05'), saved(600000, '2027-01', false)]
    expect(goalStatus(goal, entries, july)).toBe('behind')
  })

  it('judges a goal without a deadline on its forecast from the month on', () => {
    const open = makeGoal({ deadline: undefined })
    expect(goalStatus(open, [], july)).toBe('behind')
    expect(goalStatus(open, [saved(1200000, '2031-01', false, open.id)], july)).toBe('on-track')
  })

  it('is on track when the deadline is this month and the forecast gets there', () => {
    const due = makeGoal({ deadline: july })
    expect(goalStatus(due, [saved(1200000, '2026-07', false, due.id)], july)).toBe('on-track')
  })

  it('is overdue past the deadline even when the forecast had reached the target', () => {
    const late = makeGoal({ deadline: m('2026-06') })
    expect(goalStatus(late, [saved(1200000, '2026-05', false, late.id)], july)).toBe('overdue')
  })

  it('treats a deadline in the current month as still open, not overdue', () => {
    const due = makeGoal({ deadline: july })
    expect(goalStatus(due, [], july)).toBe('behind')
  })
})
