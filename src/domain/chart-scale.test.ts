import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { chartScale, depthOf } from './chart-scale'
import type { Cents } from './money'

const scale = (...values: number[]) => chartScale(values as Cents[])

describe('chartScale', () => {
  it('is the axis the dashboard is drawn with, for the figures it is drawn with', () => {
    expect(scale(991_000, 860_000, 160_000).ticks).toEqual([
      0, 250_000, 500_000, 750_000, 1_000_000,
    ])
  })

  it('goes below zero only for a value that does', () => {
    expect(scale(500_000, -120_000)).toEqual({
      min: -200_000,
      max: 600_000,
      ticks: [-200_000, 0, 200_000, 400_000, 600_000],
    })
    expect(scale(-300_000).max).toBe(0)
  })

  it('ends on the largest value when that is already round', () => {
    expect(scale(400_000).max).toBe(400_000)
  })

  it('has a height with nothing but zeros, and with no values', () => {
    expect(scale(0, 0).ticks).toEqual([0, 100])
    expect(scale().ticks).toEqual([0, 100])
  })

  it('never steps by less than a whole unit', () => {
    expect(scale(120).ticks).toEqual([0, 100, 200])
  })

  it('holds every value, in whole cents, with zero on a tick', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 }), { minLength: 1 }),
        (values) => {
          const { min, max, ticks } = scale(...values)
          expect(min).toBeLessThanOrEqual(Math.min(...values))
          expect(max).toBeGreaterThanOrEqual(Math.max(...values))
          expect(ticks.some((tick) => tick === 0)).toBe(true)
          expect(ticks.every(Number.isInteger)).toBe(true)
          expect(ticks.length).toBeGreaterThanOrEqual(2)
          expect(ticks.length).toBeLessThanOrEqual(6)
        },
      ),
    )
  })
})

describe('depthOf', () => {
  it('measures down from the top of the axis, through zero', () => {
    const axis = scale(500_000, -120_000)
    expect(depthOf(axis.max, axis)).toBe(0)
    expect(depthOf(0, axis)).toBe(0.75)
    expect(depthOf(axis.min, axis)).toBe(1)
  })
})
