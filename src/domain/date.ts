import type { Branded } from './brand'
import { daysInMonth, type Month } from './month'

/**
 * A calendar date string in ISO format (`YYYY-MM-DD`).
 *
 * Represents a discrete calendar day without time or timezone components.
 */
export type IsoDate = Branded<string, 'IsoDate'>

/**
 * An ISO 8601 full timestamp string with explicit timezone/offset (e.g. `2026-08-05T14:30:00.000Z`).
 *
 * Used exclusively for audit fields (`createdAt`, `completedAt`).
 */
export type Timestamp = Branded<string, 'Timestamp'>

const ISO_DATE_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const TIMESTAMP_PATTERN =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):?[0-5]\d)$/i

/** Thrown for a malformed or invalid calendar ISO date. */
export class InvalidIsoDateError extends Error {
  readonly value: string

  constructor(value: string) {
    super(`Invalid ISO date: ${value}`)
    this.name = 'InvalidIsoDateError'
    this.value = value
  }
}

function parse(value: string): [year: number, month: number, day: number] {
  if (typeof value !== 'string') throw new InvalidIsoDateError(String(value))

  const match = ISO_DATE_PATTERN.exec(value)
  if (!match) throw new InvalidIsoDateError(value)

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  const date = new Date(year, month - 1, day)
  date.setFullYear(year)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new InvalidIsoDateError(value)
  }

  return [year, month, day]
}

/**
 * Parses and validates an ISO date string (`YYYY-MM-DD`).
 *
 * Throws InvalidIsoDateError if malformed or representing an invalid calendar date.
 */
export function parseIsoDate(value: string): IsoDate {
  parse(value)
  return value as IsoDate
}

/**
 * Whether a value is a well-formed, valid calendar ISO date (`YYYY-MM-DD`).
 */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false
  try {
    parse(value)
    return true
  } catch {
    return false
  }
}

/** The day of the month of a valid date, 1–31. */
export function dayOfMonth(date: IsoDate): number {
  return parse(date)[2]
}

/** The month a valid date falls in — how an entry's `month` follows its `date`. */
export function monthOfDate(date: IsoDate): Month {
  return date.slice(0, 7) as Month
}

/**
 * The date that falls on `day` in `month`, clamped to the month's last day: day
 * 31 in April is 30 April, and in February the 28th or 29th. This is how a
 * recurrence's occurrence gets its date (`RecurrenceTemplate.day`).
 */
export function dateInMonth(month: Month, day: number): IsoDate {
  const clamped = Math.min(day, daysInMonth(month))
  return `${month}-${String(clamped).padStart(2, '0')}` as IsoDate
}

/**
 * Returns the current instant as an ISO 8601 Timestamp.
 *
 * `clock` is an injectable parameter so tests can pin time without global mocks.
 */
export function now(clock: () => Date = () => new Date()): Timestamp {
  return clock().toISOString() as Timestamp
}

/**
 * Whether a value is a well-formed ISO 8601 timestamp with timezone.
 */
export function isTimestamp(value: unknown): value is Timestamp {
  if (typeof value !== 'string' || !TIMESTAMP_PATTERN.test(value)) {
    return false
  }
  const datePart = value.split('T')[0]
  if (!datePart || !isIsoDate(datePart)) {
    return false
  }
  // check-patterns-ignore-next-line: validating string timestamp is legitimate here
  return !Number.isNaN(Date.parse(value))
}

/** The instant a valid timestamp names, for handing to `Intl` or reading its local day. */
export function timestampToDate(value: Timestamp): Date {
  // check-patterns-ignore-next-line: a timestamp carries its offset, so parsing it is unambiguous
  return new Date(value)
}

/** The local calendar day a `Date` falls on — read from its local parts, never `toISOString()`, which is the UTC day. */
export function isoDateOf(date: Date): IsoDate {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}` as IsoDate
}

/** The local midnight of a valid date, for handing to `Intl` — built from parts, never parsed. */
export function isoDateToDate(date: IsoDate): Date {
  const [year, month, day] = parse(date)
  const result = new Date(year, month - 1, day)
  result.setFullYear(year)
  return result
}

/** Today, in the running timezone. `clock` is injectable so tests pin time without global mocks. */
export function today(clock: () => Date = () => new Date()): IsoDate {
  return isoDateOf(clock())
}

/** The date `n` days from `date` — negative steps back — across month and year boundaries. */
export function addDays(date: IsoDate, n: number): IsoDate {
  const result = isoDateToDate(date)
  result.setDate(result.getDate() + n)
  return isoDateOf(result)
}

export const DAYS_PER_WEEK = 7

/**
 * Six weeks: the most a month can span (a 31-day month starting on a
 * Saturday). Every month gets all six so the calendar never changes height
 * while the user pages through it.
 */
export const CALENDAR_WEEKS = 6

/**
 * The days a month calendar shows, Sunday first: the Sunday on or before the
 * 1st, then `CALENDAR_WEEKS` full weeks. Days of the neighbouring months fill
 * the first and last rows.
 */
export function calendarGrid(month: Month): IsoDate[] {
  const first = dateInMonth(month, 1)
  const start = addDays(first, -isoDateToDate(first).getDay())
  return Array.from({ length: CALENDAR_WEEKS * DAYS_PER_WEEK }, (_, index) => addDays(start, index))
}
