import type { Branded } from './brand'

/**
 * An integer number of currency cents.
 *
 * All monetary amounts in Nagi are stored as integer cents to avoid floating point
 * rounding errors. Formatting for display occurs at the UI edge via useFormatters().
 */
export type Cents = Branded<number, 'Cents'>

/** Thrown for a malformed monetary string representation. */
export class InvalidCentsError extends Error {
  readonly value: string

  constructor(value: string) {
    super(`Invalid cents: ${value}`)
    this.name = 'InvalidCentsError'
    this.value = value
  }
}

/**
 * Whether a value is a finite integer representing Cents.
 */
export function isCents(value: unknown): value is Cents {
  return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value)
}

/** Named constant for zero cents. */
export const ZERO_CENTS: Cents = 0 as Cents

/** Adds two Cents values. */
export function add(a: Cents, b: Cents): Cents {
  return (a + b) as Cents
}

/** Subtracts b from a. */
export function subtract(a: Cents, b: Cents): Cents {
  return (a - b) as Cents
}

/** Sums an array of Cents values, returning ZERO_CENTS for an empty list. */
export function sum(values: Cents[]): Cents {
  return values.reduce<Cents>((acc, v) => (acc + v) as Cents, ZERO_CENTS)
}

const CANONICAL_CENTS_PATTERN = /^[+-]?\d+(\.\d{1,2})?$/

/**
 * Parses a canonical machine-decimal string — the exact inverse of `formatCents`
 * (`"1234.56"`, `"-50.5"`) — into integer Cents, rounding once.
 *
 * This is not a user-facing input parser: a locale's decimal/thousands
 * convention (`1.234,56` vs `1,234.56`) is genuinely ambiguous without knowing
 * which locale typed it, and nothing in Phase 1 has a form to attach that
 * decision to. `parseCents` exists for the boundary that already speaks one
 * unambiguous format — JSON export/import round-tripping a `Cents` serialised
 * as a string. Amount *input* parsing belongs with the component that first
 * renders an amount field, driven by the resolved locale from
 * `useSettingsStore`, not guessed at here.
 *
 * Throws InvalidCentsError if the string is not exactly that shape.
 */
export function parseCents(input: string): Cents {
  if (typeof input !== 'string' || !CANONICAL_CENTS_PATTERN.test(input)) {
    throw new InvalidCentsError(String(input))
  }

  return Math.round(Number.parseFloat(input) * 100) as Cents
}

/** The separator a locale writes between whole units and cents. */
export type DecimalSeparator = ',' | '.'

/**
 * What a typed amount turned out to be. Empty and invalid are kept apart from
 * each other and from zero: "nothing typed" may be fine on an optional field,
 * while "typed something that is not an amount" never is, and neither of them
 * may quietly become `ZERO_CENTS` — an amount of zero is a value somebody
 * chose, not a fallback.
 */
export type ParsedAmount =
  { status: 'empty' } | { status: 'invalid' } | { status: 'valid'; cents: Cents }

/** Digits in a thousands group after the first one — `1.234.567`. */
const DIGITS_PER_GROUP = 3

/**
 * A currency code (`BRL`) or the letter half of a symbol (the `R` of `R$`,
 * once the `$` is gone) at the start or the end of a pasted amount.
 */
const CURRENCY_CODE_AT_ENDS = /^[A-Z]{1,3}(?=-?[\d.,])|(?<=[\d.,])[A-Z]{1,3}$/g

/** The most cents digits an amount can carry. */
const MAX_FRACTION_DIGITS = 2

/**
 * Parses free-typed input in the reader's locale into Cents — unlike
 * `parseCents`, which exists for a machine round-trip.
 *
 * The locale's `decimalSeparator` is the only decimal separator; the other
 * of `.`/`,` is the thousands grouping, accepted only in well-formed groups of
 * three. So in pt-BR `1.234` is R$ 1.234,00 and `12.5` is invalid rather than
 * a guess, and in en `1.234` is invalid (three cents digits) rather than a
 * silent truncation. Whitespace, currency signs and a currency code at either
 * end are ignored, so a pasted `R$ 1.234,56` or `BRL 10` parses; any other
 * letter makes the input invalid — `1o0` is a typo, not R$ 10,00. A minus sign
 * is accepted only in front. `-0` is zero, never negative zero.
 */
export function parseAmount(input: string, decimalSeparator: DecimalSeparator): ParsedAmount {
  if (input.trim() === '') return { status: 'empty' }

  const compact = input.replace(/[\p{Sc}\s]/gu, '').replace(CURRENCY_CODE_AT_ENDS, '')
  const negative = compact.startsWith('-')
  const unsigned = negative ? compact.slice(1) : compact
  const grouping = decimalSeparator === ',' ? '.' : ','

  const halves = unsigned.split(decimalSeparator)
  if (halves.length > 2) return { status: 'invalid' }
  const [whole = '', fraction = ''] = halves

  const groupedWhole = new RegExp(
    `^\\d{1,${DIGITS_PER_GROUP}}(\\${grouping}\\d{${DIGITS_PER_GROUP}})+$`,
  )
  const wholeIsValid = /^\d*$/.test(whole) || groupedWhole.test(whole)
  const fractionIsValid = new RegExp(`^\\d{0,${MAX_FRACTION_DIGITS}}$`).test(fraction)
  if (!wholeIsValid || !fractionIsValid || whole + fraction === '') return { status: 'invalid' }

  const units = Number(whole.split(grouping).join('') || '0')
  const cents = units * 100 + Number(fraction.padEnd(MAX_FRACTION_DIGITS, '0'))
  if (!Number.isSafeInteger(cents)) return { status: 'invalid' }

  // `0 * -1` is `-0`, which formats as "-R$ 0,00": zero has no sign.
  return { status: 'valid', cents: (negative && cents !== 0 ? -cents : cents) as Cents }
}

/**
 * Formats Cents into a canonical 2-decimal neutral string (`1234.56` or `-50.25`).
 *
 * This is a machine representation suitable for serialization or round-tripping.
 * User-facing display formatting is handled by src/i18n/formatters.ts.
 */
export function formatCents(value: Cents): string {
  const sign = value < 0 ? '-' : ''
  const abs = Math.abs(value)
  const dollars = Math.floor(abs / 100)
  const cents = abs % 100
  return `${sign}${dollars}.${String(cents).padStart(2, '0')}`
}
