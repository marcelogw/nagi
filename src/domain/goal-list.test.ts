import { describe, expect, it } from 'vitest'
import type { Timestamp } from './date'
import type { Uuid } from './ids'
import type { Cents } from './money'
import type { Month } from './month'
import {
  describeGoal,
  filterGoals,
  goalsSummary,
  isDone,
  savedInMonth,
  sortGoals,
  wholePercent,
} from './goal-list'
import { makeGoal, makeSavingsEntry } from './testing/fixtures'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const MONTH = m('2026-07')
const byName = (a: string, b: string) => a.localeCompare(b, 'en')

let next = 0
function saved(goalId: string, amount: number, month = '2026-05', confirmed = true) {
  next += 1
  return makeSavingsEntry({
    id: `savings-${next}` as Uuid,
    goalId: goalId as Uuid,
    month: m(month),
    amount: cents(amount),
    confirmed,
  })
}

const reserve = makeGoal({
  id: 'reserve' as Uuid,
  name: 'Reserve',
  targetAmount: cents(2400000),
  deadline: m('2026-12'),
})
const trip = makeGoal({
  id: 'trip' as Uuid,
  name: 'Trip',
  targetAmount: cents(900000),
  deadline: m('2026-12'),
})
const laptop = makeGoal({
  id: 'laptop' as Uuid,
  name: 'Laptop',
  targetAmount: cents(650000),
  deadline: m('2026-07'),
})
const car = makeGoal({ id: 'car' as Uuid, name: 'Car', targetAmount: cents(4000000) })
const late = makeGoal({
  id: 'late' as Uuid,
  name: 'Late',
  targetAmount: cents(100000),
  deadline: m('2026-03'),
})
const marked = makeGoal({
  id: 'marked' as Uuid,
  name: 'Marked',
  targetAmount: cents(100000),
  status: 'completed',
  completedAt: '2026-06-01T00:00:00.000Z' as never,
})

const entries = [
  saved('reserve', 1560000),
  saved('trip', 415000),
  saved('laptop', 650000),
  saved('car', 830000),
  saved('reserve', 100000, '2026-07'),
  saved('reserve', 50000, '2026-07', false),
]

describe('isDone', () => {
  it('takes completed and reached, and nothing else', () => {
    expect(isDone('completed')).toBe(true)
    expect(isDone('reached')).toBe(true)
    expect(isDone('overdue')).toBe(false)
    expect(isDone('on-track')).toBe(false)
    expect(isDone('behind')).toBe(false)
  })
})

describe('filterGoals', () => {
  const goals = [reserve, trip, laptop, late, marked]

  it('keeps every goal for all', () => {
    expect(filterGoals(goals, entries, MONTH, 'all')).toEqual(goals)
  })

  it('keeps reached and completed goals for done', () => {
    expect(filterGoals(goals, entries, MONTH, 'done').map((g) => g.id)).toEqual([
      'laptop',
      'marked',
    ])
  })

  it('keeps the rest, overdue included, for in-progress', () => {
    expect(filterGoals(goals, entries, MONTH, 'in-progress').map((g) => g.id)).toEqual([
      'reserve',
      'trip',
      'late',
    ])
  })
})

describe('sortGoals', () => {
  const goals = [car, trip, reserve, laptop, late]
  const ids = (sort: Parameters<typeof sortGoals>[3]) =>
    sortGoals(goals, entries, MONTH, sort, byName).map((g) => g.id)

  it('puts the nearest deadline first, a past one before it, and no deadline last', () => {
    // reserve and trip share December: the one missing more comes first.
    expect(ids('deadline')).toEqual(['late', 'laptop', 'reserve', 'trip', 'car'])
  })

  it('ties two goals without a deadline on what they miss', () => {
    const small = makeGoal({ id: 'small' as Uuid, targetAmount: cents(1000) })
    expect(sortGoals([small, car], entries, MONTH, 'deadline', byName).map((g) => g.id)).toEqual([
      'car',
      'small',
    ])
  })

  it('puts the most progress first', () => {
    expect(ids('progress')).toEqual(['laptop', 'reserve', 'trip', 'car', 'late'])
  })

  it('puts the least missing first', () => {
    expect(ids('remaining')).toEqual(['laptop', 'late', 'trip', 'reserve', 'car'])
  })

  it('puts the largest target first', () => {
    expect(ids('target')).toEqual(['car', 'reserve', 'trip', 'laptop', 'late'])
  })

  it('orders names with the collator it is given', () => {
    expect(ids('name')).toEqual(['car', 'laptop', 'late', 'reserve', 'trip'])
  })

  it('leaves its input alone', () => {
    const input = [car, trip]
    sortGoals(input, entries, MONTH, 'name', byName)
    expect(input).toEqual([car, trip])
  })
})

describe('savedInMonth', () => {
  it("adds the goal's confirmed entries dated in the month", () => {
    expect(savedInMonth(reserve, entries, MONTH)).toBe(100000)
  })

  it('is zero in a month with none', () => {
    expect(savedInMonth(trip, entries, MONTH)).toBe(0)
  })
})

describe('goalsSummary', () => {
  it('adds every goal, whatever is shown', () => {
    expect(goalsSummary([reserve, trip, laptop, car, marked], entries, MONTH)).toEqual({
      saved: 1560000 + 100000 + 415000 + 650000 + 830000,
      target: 2400000 + 900000 + 650000 + 4000000 + 100000,
      savedThisMonth: 100000,
      done: 2,
      count: 5,
    })
  })

  it('is all zero with no goals', () => {
    expect(goalsSummary([], entries, MONTH)).toEqual({
      saved: 0,
      target: 0,
      savedThisMonth: 0,
      done: 0,
      count: 0,
    })
  })
})

describe('wholePercent', () => {
  it('rounds down, so one cent short is never 100%', () => {
    expect(wholePercent(cents(999999), cents(1000000))).toBe(99)
    expect(wholePercent(cents(6550), cents(10000))).toBe(65)
  })

  // 0.29 * 100 is 28.999… in floating point; the percent is worked out in
  // integers so a float never drops it a point.
  it.each([2900, 5700, 5800])('reads %i of 10000 cents exactly', (amount) => {
    expect(wholePercent(cents(amount), cents(10000))).toBe(amount / 100)
  })

  it('stays within 0 and 100', () => {
    expect(wholePercent(cents(10000), cents(10000))).toBe(100)
    expect(wholePercent(cents(14000), cents(10000))).toBe(100)
    expect(wholePercent(cents(-1000), cents(10000))).toBe(0)
  })

  it('reads a target of nothing as full, as progress does', () => {
    expect(wholePercent(cents(0), cents(0))).toBe(100)
  })
})

describe('describeGoal', () => {
  it('gathers what a card draws for a goal behind its forecast', () => {
    expect(describeGoal(reserve, entries, MONTH)).toEqual({
      status: 'behind',
      done: false,
      reachedTarget: false,
      saved: 1660000,
      forecast: 1710000,
      remaining: 740000,
      percent: 69,
      forecastPercent: 71,
      share: 1660000 / 2400000,
      forecastShare: 1710000 / 2400000,
      savedThisMonth: 100000,
      monthsLeft: 5,
      monthlyNeed: 148000,
    })
  })

  it('reads a reached goal as done and full, with nothing left to save', () => {
    const view = describeGoal(laptop, entries, MONTH)
    expect(view).toMatchObject({
      status: 'reached',
      done: true,
      reachedTarget: true,
      percent: 100,
      remaining: 0,
    })
    expect(view.monthlyNeed).toBeNull()
  })

  it('tells a goal marked done short of its target from one that reached it', () => {
    const shortOfIt = makeGoal({
      ...reserve,
      status: 'completed',
      completedAt: '2026-07-10T12:00:00.000Z' as Timestamp,
    })
    expect(describeGoal(shortOfIt, entries, MONTH)).toMatchObject({
      status: 'completed',
      done: true,
      reachedTarget: false,
      percent: 69,
    })
  })

  it('has no months left nor monthly need without a deadline', () => {
    expect(describeGoal(car, entries, MONTH)).toMatchObject({
      monthsLeft: null,
      monthlyNeed: null,
    })
  })
})
