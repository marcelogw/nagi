import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbitraryLocalIsoDate, arbitraryLocalMonth } from './testing/arbitraries'
import {
  addDays,
  CALENDAR_WEEKS,
  calendarGrid,
  DAYS_PER_WEEK,
  dateInMonth,
  isoDateOf,
  isoDateToDate,
  today,
  monthOfDate,
  dayOfMonth,
  InvalidIsoDateError,
  isIsoDate,
  isTimestamp,
  now,
  parseIsoDate,
} from './date'
import { MAX_DAY_OF_MONTH, MIN_DAY_OF_MONTH } from './entities'
import { daysInMonth, type Month } from './month'

describe('parseIsoDate', () => {
  it.each(['2026-08-05', '2026-02-28', '2024-02-29', '0999-12-31'])(
    'accepts valid ISO date %o',
    (value) => {
      expect(parseIsoDate(value)).toBe(value)
    },
  )

  it.each([
    '2026-02-31', // Feb 31 does not exist
    '2026-04-31', // April has 30 days
    '2026-13-01', // Invalid month 13
    '2026-00-10', // Invalid month 00
    '2026-08-00', // Invalid day 00
    '2026-8-5',
    '2026/08/05',
    'banana',
    '',
  ])('rejects invalid ISO date %o with InvalidIsoDateError', (value) => {
    expect(() => parseIsoDate(value)).toThrow(InvalidIsoDateError)
  })

  it.each([null, undefined, 42, {}, Symbol('2026-08-05')])(
    'rejects non-string %o with InvalidIsoDateError',
    (value) => {
      expect(() => parseIsoDate(value as unknown as string)).toThrow(InvalidIsoDateError)
    },
  )

  it('sets error properties correctly', () => {
    const error = new InvalidIsoDateError('invalid-date')
    expect(error.name).toBe('InvalidIsoDateError')
    expect(error.value).toBe('invalid-date')
    expect(error.message).toBe('Invalid ISO date: invalid-date')
  })
})

describe('dateInMonth', () => {
  const m = (value: string): Month => value as Month

  it('places the day in the month when the month has it', () => {
    expect(dateInMonth(m('2026-03'), 5)).toBe('2026-03-05')
    expect(dateInMonth(m('2026-03'), 31)).toBe('2026-03-31')
  })

  it('clamps to the last day of a shorter month', () => {
    expect(dateInMonth(m('2026-04'), 31)).toBe('2026-04-30')
    expect(dateInMonth(m('2026-02'), 30)).toBe('2026-02-28')
    expect(dateInMonth(m('2024-02'), 31)).toBe('2024-02-29')
    expect(dateInMonth(m('1900-02'), 29)).toBe('1900-02-28')
    expect(dateInMonth(m('2000-02'), 29)).toBe('2000-02-29')
  })

  it('always yields a valid date in that month, on the day or the last day', () => {
    fc.assert(
      fc.property(
        arbitraryLocalMonth(),
        fc.integer({ min: MIN_DAY_OF_MONTH, max: MAX_DAY_OF_MONTH }),
        (month, day) => {
          const date = dateInMonth(month, day)
          expect(isIsoDate(date)).toBe(true)
          expect(date.startsWith(`${month}-`)).toBe(true)
          expect(dayOfMonth(date)).toBe(Math.min(day, daysInMonth(month)))
        },
      ),
    )
  })
})

describe('isIsoDate', () => {
  it.each(['2026-08-05', '2026-02-28', '2024-02-29'])('returns true for %o', (value) => {
    expect(isIsoDate(value)).toBe(true)
  })

  it.each(['2026-02-31', '2026-13-01', 'invalid', ''])('returns false for %o', (value) => {
    expect(isIsoDate(value)).toBe(false)
  })

  it.each([null, undefined, 123, {}])('returns false for non-string %o', (value) => {
    expect(isIsoDate(value)).toBe(false)
  })
})

describe('now', () => {
  it('returns a timestamp using default clock', () => {
    const current = now()
    expect(isTimestamp(current)).toBe(true)
  })

  it('uses custom clock function when provided', () => {
    // check-patterns-ignore-next-line: test needs an explicit ISO timestamp Date
    const customDate = new Date('2026-08-05T14:30:00.000Z')
    const current = now(() => customDate)
    expect(current).toBe('2026-08-05T14:30:00.000Z')
    expect(isTimestamp(current)).toBe(true)
  })
})

describe('isTimestamp', () => {
  it.each([
    '2026-08-05T14:30:00.000Z',
    '2026-08-05T14:30:00Z',
    '2026-08-05T14:30:00-03:00',
    '2026-08-05T14:30:00+05:30',
  ])('accepts valid timestamp %o', (value) => {
    expect(isTimestamp(value)).toBe(true)
  })

  it.each([
    '2026-08-05', // Date only, no time or timezone
    '2026-08-05T14:30:00', // No timezone offset
    '2026-02-31T14:30:00Z', // Invalid calendar date
    'banana',
    '',
  ])('rejects invalid timestamp %o', (value) => {
    expect(isTimestamp(value)).toBe(false)
  })

  it.each([null, undefined, 42, {}, Symbol('ts')])('rejects non-string %o', (value) => {
    expect(isTimestamp(value)).toBe(false)
  })
})

// Property-based coverage (fast-check), attacking calendar arithmetic across
// the arbitrary's full year range — including leap years — rather than the
// hand-picked dates above. Every arbitrary comes from
// src/domain/testing/arbitraries.ts.
describe('properties', () => {
  it('every generated calendar date round-trips through parseIsoDate unchanged', () => {
    fc.assert(
      fc.property(arbitraryLocalIsoDate(), (date) => {
        expect(parseIsoDate(date)).toBe(date)
        expect(isIsoDate(date)).toBe(true)
      }),
    )
  })

  it('accepts Feb 29 exactly on leap years, by an oracle independent of Date', () => {
    // The Gregorian leap-year rule, spelled out directly rather than asked of
    // `Date` — the point is to catch a mistake in date.ts's own leap-year
    // handling, not to restate it with the same tool that could share its bug.
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 9900 }), (year) => {
        const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
        const feb29 = `${String(year).padStart(4, '0')}-02-29`
        expect(isIsoDate(feb29)).toBe(isLeapYear)
      }),
    )
  })
})

describe('monthOfDate', () => {
  it('is the month a date falls in, and round-trips through dateInMonth', () => {
    fc.assert(
      fc.property(arbitraryLocalIsoDate(), (date) => {
        const month = monthOfDate(date)
        expect(dateInMonth(month, Number(date.slice(8)))).toBe(date)
      }),
    )
  })
})

describe('isoDateOf / isoDateToDate', () => {
  it('reads the local day, not the UTC one', () => {
    // 22:30 in São Paulo is already the next day in UTC.
    expect(isoDateOf(new Date(2026, 6, 31, 22, 30))).toBe('2026-07-31')
  })

  it('round-trips any valid date', () => {
    fc.assert(
      fc.property(arbitraryLocalIsoDate(), (date) => {
        expect(isoDateOf(isoDateToDate(date))).toBe(date)
      }),
    )
  })
})

describe('today', () => {
  it('is the clock’s local day', () => {
    expect(today(() => new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01')
  })
})

describe('addDays', () => {
  it.each([
    ['2026-01-31', 1, '2026-02-01'],
    ['2026-03-01', -1, '2026-02-28'],
    ['2024-03-01', -1, '2024-02-29'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2026-07-16', 0, '2026-07-16'],
  ] as const)('%s %+d → %s', (date, n, expected) => {
    expect(addDays(parseIsoDate(date), n)).toBe(expected)
  })
})

describe('calendarGrid', () => {
  it('starts on the Sunday on or before the 1st and runs six full weeks', () => {
    // 1 July 2026 is a Wednesday.
    const grid = calendarGrid('2026-07' as Month)

    expect(grid).toHaveLength(CALENDAR_WEEKS * DAYS_PER_WEEK)
    expect(grid[0]).toBe('2026-06-28')
    expect(grid[3]).toBe('2026-07-01')
    expect(grid.at(-1)).toBe('2026-08-08')
  })

  it('starts on the 1st itself when the month opens on a Sunday', () => {
    // 1 February 2026 is a Sunday.
    expect(calendarGrid('2026-02' as Month)[0]).toBe('2026-02-01')
  })

  it('contains every day of the month, in order and without gaps', () => {
    fc.assert(
      fc.property(arbitraryLocalMonth(), (month) => {
        const grid = calendarGrid(month)
        const inMonth = grid.filter((date) => monthOfDate(date) === month)
        expect(inMonth).toHaveLength(daysInMonth(month))
        expect(inMonth[0]).toBe(dateInMonth(month, 1))
        for (let i = 1; i < grid.length; i++) expect(grid[i]).toBe(addDays(grid[i - 1]!, 1))
      }),
    )
  })
})
