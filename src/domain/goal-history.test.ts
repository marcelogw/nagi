import { describe, expect, it } from 'vitest'
import type { IsoDate, Timestamp } from './date'
import type { Uuid } from './ids'
import type { Cents } from './money'
import type { Month } from './month'
import { goalHistory } from './goal-history'
import { confirmedTotal } from './goals'
import { makeGoal, makeSavingsEntry } from './testing/fixtures'

const goal = makeGoal({ id: 'reserve' as Uuid })

let next = 0
function moved(
  date: string,
  amount: number,
  extra: {
    location?: string
    yieldRate?: string
    confirmed?: boolean
    goalId?: string
    createdAt?: string
  } = {},
) {
  next += 1
  return makeSavingsEntry({
    id: `savings-${next}` as Uuid,
    goalId: (extra.goalId ?? 'reserve') as Uuid,
    month: date.slice(0, 7) as Month,
    date: date as IsoDate,
    amount: amount as Cents,
    confirmed: extra.confirmed ?? true,
    location: extra.location,
    yieldRate: extra.yieldRate,
    ...(extra.createdAt ? { createdAt: extra.createdAt as Timestamp } : {}),
  })
}

describe('goalHistory', () => {
  it('lists the confirmed movements of the goal, newest first', () => {
    const entries = [
      moved('2026-05-10', 200000),
      moved('2026-07-05', 100000),
      moved('2026-06-05', 150000),
      moved('2026-08-05', 90000, { confirmed: false }),
      moved('2026-07-06', 70000, { goalId: 'trip' }),
    ]

    const history = goalHistory(goal, entries)

    expect(history.movements.map((entry) => entry.date)).toEqual([
      '2026-07-05',
      '2026-06-05',
      '2026-05-10',
    ])
  })

  it('orders two movements of one day by when they were entered', () => {
    const first = moved('2026-07-05', 100, { createdAt: '2026-07-05T09:00:00.000Z' })
    const second = moved('2026-07-05', 200, { createdAt: '2026-07-05T10:00:00.000Z' })

    expect(goalHistory(goal, [first, second]).movements).toEqual([second, first])
  })

  it('adds up to the saved total the goal card shows', () => {
    const entries = [
      moved('2026-05-10', 200000),
      moved('2026-06-05', 150000),
      moved('2026-08-05', 90000, { confirmed: false }),
    ]

    expect(goalHistory(goal, entries).total).toBe(confirmedTotal(goal, entries))
  })

  it('adds the money up by place, largest first, with the latest return noted there', () => {
    const entries = [
      moved('2026-03-12', 180000, { location: 'Tesouro Selic', yieldRate: '10,5% a.a.' }),
      moved('2026-01-15', 150000, { location: 'Tesouro Selic', yieldRate: '10% a.a.' }),
      moved('2026-07-05', 100000, { location: 'Conta Nubank', yieldRate: '100% CDI' }),
      moved('2026-06-05', 150000, { location: ' Conta Nubank ' }),
    ]

    expect(goalHistory(goal, entries).places).toEqual([
      { location: 'Tesouro Selic', total: 330000, yieldRate: '10,5% a.a.' },
      { location: 'Conta Nubank', total: 250000, yieldRate: '100% CDI' },
    ])
  })

  it('keeps a return noted on an older movement when the newer ones note none', () => {
    const entries = [
      moved('2026-07-05', 100000, { location: 'CDB', yieldRate: ' ' }),
      moved('2026-06-05', 100000, { location: 'CDB', yieldRate: '108% CDI' }),
    ]

    expect(goalHistory(goal, entries).places[0]?.yieldRate).toBe('108% CDI')
  })

  it('counts money saved with no place under a place of its own', () => {
    const entries = [moved('2026-07-05', 100000), moved('2026-06-05', 50000, { location: '  ' })]

    expect(goalHistory(goal, entries).places).toEqual([
      { location: '', total: 150000, yieldRate: '' },
    ])
  })

  it('breaks a tie between two places by name', () => {
    const entries = [
      moved('2026-07-05', 100000, { location: 'Zeta' }),
      moved('2026-06-05', 100000, { location: 'Alpha' }),
    ]

    expect(goalHistory(goal, entries).places.map((place) => place.location)).toEqual([
      'Alpha',
      'Zeta',
    ])
  })

  it('is empty for a goal nothing was saved for', () => {
    expect(goalHistory(goal, [moved('2026-07-05', 100, { goalId: 'trip' })])).toEqual({
      movements: [],
      places: [],
      total: 0,
    })
  })
})
