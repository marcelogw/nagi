import { describe, expect, it } from 'vitest'
import { roundHalfAway } from './round'

describe('roundHalfAway', () => {
  it('takes a half away from zero, both ways', () => {
    expect([2.5, -2.5, 2.4, -2.4].map(roundHalfAway)).toEqual([3, -3, 2, -2])
  })

  it('reads a half through the noise a float leaves on it', () => {
    expect(0.145 * 100).toBeLessThan(14.5)
    expect(roundHalfAway(0.145 * 100)).toBe(15)
  })
})
