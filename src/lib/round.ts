/**
 * To the nearest whole, a half going away from zero as `Intl` rounds one;
 * `Math.round` lifts −0.5. The float's noise goes first: 0.145 * 100 is
 * 14.499999999999998, and that is a half.
 */
export function roundHalfAway(value: number): number {
  return Math.sign(value) * Math.round(Number(Math.abs(value).toFixed(6)))
}
