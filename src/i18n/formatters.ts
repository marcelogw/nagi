import { useMemo } from 'react'
import { useFormatter, useLocale } from 'use-intl'
import type { DecimalSeparator } from '@/domain/money'
import { isoDateToDate, timestampToDate, type IsoDate, type Timestamp } from '@/domain/date'
import { monthToDate, type Month } from '@/domain/month'
import { useSettingsStore } from '@/stores/settings-store'
import { APP_TIME_ZONE } from './locales'

/**
 * The app's formatters, with locale and currency already bound.
 *
 * A hook and only a hook, deliberately. The predecessor exported
 * `formatCurrency(value, locale = 'pt-BR')`, and all 36 call sites took the
 * default — the app rendered Brazilian currency to everyone, in every language,
 * and nothing failed. There is no way to reach a formatter here without being
 * inside the provider, so that class of call site cannot be written.
 */
/** Digits after the decimal separator in a `Cents` amount: hundredths. */
const CENTS_DIGITS = 2

export function useFormatters() {
  const format = useFormatter()
  const locale = useLocale()
  const currency = useSettingsStore((state) => state.currency)

  // Built once per locale and currency rather than per call: a list of fifty
  // amounts would otherwise construct a hundred formatters on every render.
  // `Intl.NumberFormat` is reached for directly because `use-intl` returns a
  // finished string and offers no `formatToParts`. The locale is the app's
  // own (`useLocale`), never the browser's — that distinction is the whole
  // reason this module exists.
  const intl = useMemo(() => {
    const unsigned = new Intl.NumberFormat(locale, { style: 'currency', currency })
    // The amount an input edits is always whole units and two cents digits:
    // `Cents` is hundredths, so a currency with no minor unit (JPY) or three
    // (KWD) would otherwise round cents away or print a third digit the parser
    // then refuses. Same reason the decimal glyph comes from a plain number,
    // not the currency — a currency with no fraction has no decimal part.
    const plain = new Intl.NumberFormat(locale, {
      minimumFractionDigits: CENTS_DIGITS,
      maximumFractionDigits: CENTS_DIGITS,
    })
    return {
      unsigned,
      signed: new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        signDisplay: 'always',
      }),
      // No cents, and no minus on what rounds to zero.
      whole: new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        signDisplay: 'negative',
      }),
      // A change, not an amount: a rise says so, and what rounds to zero has no sign.
      wholeChange: new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        signDisplay: 'exceptZero',
      }),
      // Two digits: an axis step is never finer than a quarter of its magnitude.
      compact: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }),
      plain,
      decimalSeparator: (plain.formatToParts(1.5).find((part) => part.type === 'decimal')?.value ??
        '.') as DecimalSeparator,
      currencySymbol:
        unsigned.formatToParts(1).find((part) => part.type === 'currency')?.value ?? currency,
      currencyNames: new Intl.DisplayNames(locale, { type: 'currency' }),
      dayShort: new Intl.DateTimeFormat(locale, {
        day: '2-digit',
        month: 'short',
        timeZone: APP_TIME_ZONE,
      }),
      monthShort: new Intl.DateTimeFormat(locale, {
        month: 'short',
        year: 'numeric',
        timeZone: APP_TIME_ZONE,
      }),
    }
  }, [locale, currency])

  const capitalised = (name: string) => name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)

  const shortMonth = (month: Month, { year = true }: { year?: boolean } = {}) =>
    intl.monthShort
      .formatToParts(monthToDate(month))
      .filter((part) => part.type === 'month' || (year && part.type === 'year'))
      .map((part) => part.value.replace('.', ''))
      .join(' ')

  return {
    /**
     * Integer cents, the money type — the divide by 100 happens here and only
     * here, at the boundary where a value stops being arithmetic and becomes
     * text. The currency is a setting, not a property of the language.
     */
    currency: (cents: number) => format.number(cents / 100, { style: 'currency', currency }),

    /**
     * The same amount, split where `MoneyText` needs to break it: everything
     * up to the decimal separator, and the separator plus the cents.
     *
     * It lives here rather than in the component because the split is a
     * *formatting* decision — which glyph separates the two halves is a
     * property of the locale, not of the markup — and the design system's rule
     * is that money becomes text exactly once, at this boundary.
     *
     */
    currencyParts: (cents: number, { signed = false }: { signed?: boolean } = {}) => {
      const parts = (signed ? intl.signed : intl.unsigned).formatToParts(cents / 100)

      // Split at the decimal separator, not by part type: a locale that puts
      // the symbol after the number ("1.234,56 €") would otherwise move it
      // in front of the cents.
      const decimal = parts.findIndex((part) => part.type === 'decimal')
      const lastFraction = parts.findLastIndex((part) => part.type === 'fraction')
      const join = (slice: Intl.NumberFormatPart[]) => slice.map((part) => part.value).join('')

      if (decimal === -1) return { main: join(parts), fraction: '', trailing: '' }
      return {
        main: join(parts.slice(0, decimal)),
        fraction: join(parts.slice(decimal, lastFraction + 1)),
        trailing: join(parts.slice(lastFraction + 1)),
      }
    },

    /** The amount rounded to whole units — `R$ 54.617` — for a total read at a glance. */
    currencyWhole: (cents: number) => intl.whole.format(cents / 100),

    /** A difference between two amounts, in whole units with its sign — `+R$ 500`. */
    currencyWholeChange: (cents: number) => intl.wholeChange.format(cents / 100),

    /**
     * An amount on a chart's axis — `2.5K`, `2,5 mil` — as short as the locale
     * writes it and without the symbol, which every other figure there carries.
     */
    amountCompact: (cents: number) => intl.compact.format(cents / 100),

    /** An amount as an amount field edits it — `1.234,50`, no symbol. */
    amountInput: (cents: number) => intl.plain.format(cents / 100),

    /** The glyph this locale puts between whole units and cents — what `parseAmount` reads. */
    decimalSeparator: intl.decimalSeparator,

    /** The configured currency's symbol in this locale (`R$`, `$`, `€`), for a field prefix. */
    currencySymbol: intl.currencySymbol,

    /**
     * Any currency as a list names it — `Brazilian Real — R$ (BRL)` — in the
     * app's language, with the symbol its amounts would carry. The symbol and
     * the code stay on one line.
     */
    currencyName: (code: string) => {
      const symbol = new Intl.NumberFormat(locale, { style: 'currency', currency: code })
        .formatToParts(1)
        .find((part) => part.type === 'currency')?.value
      return `${capitalised(intl.currencyNames.of(code) ?? code)} — ${symbol ?? code}\u00a0(${code})`
    },

    /** The localised month name, via `monthToDate` — never `new Date(month)`. */
    month: (month: Month) =>
      format.dateTime(monthToDate(month), { year: 'numeric', month: 'long' }),

    /**
     * A month in a sentence or a compact field — `Dec 2026`, `dez 2026`. The
     * month and year parts only, in the locale's order, so the joining `de`
     * some locales add drops out with the abbreviation dot, as the entry form
     * draws "a partir de dez 2026". `Intl` is reached for directly for its
     * `formatToParts`, which `use-intl` does not offer.
     */
    monthShort: (month: Month) => shortMonth(month),

    /**
     * A month's abbreviation alone — `Dec`, `dez` — without the dot, as the
     * goal form's deadline select draws it next to a separate year field.
     */
    monthAbbr: (month: Month) =>
      format.dateTime(monthToDate(month), { month: 'short' }).replace('.', ''),

    /**
     * A run of months, first to last — `Feb–Jul 2026`, `fev–jul 2026`, as the
     * dashboard's subtitle draws it. The year is said once when both ends share
     * it and on both when they do not; a single month is just that month.
     */
    monthRange: (first: Month, last: Month) => {
      if (first === last) return shortMonth(last)
      const sameYear = monthToDate(first).getFullYear() === monthToDate(last).getFullYear()
      return `${shortMonth(first, { year: !sameYear })}–${shortMonth(last)}`
    },

    /**
     * A month's name alone — `December`, `dezembro`. As the locale writes it
     * mid-sentence; `sentenceStart` capitalises it for a label that opens with
     * it ("Dezembro em diante").
     */
    monthName: (month: Month, { sentenceStart = false }: { sentenceStart?: boolean } = {}) => {
      const name = format.dateTime(monthToDate(month), { month: 'long' })
      return sentenceStart ? capitalised(name) : name
    },

    /**
     * A calendar day as a field shows it — `05 Jul 2026`, in the locale's own
     * order. Two-digit day, as the design's `formatDate` draws it.
     */
    date: (date: IsoDate) =>
      format.dateTime(isoDateToDate(date), { day: '2-digit', month: 'short', year: 'numeric' }),

    /** An instant's day and time — `22 Dec 2026, 08:14` — in the locale's own order. */
    dateTime: (at: Timestamp) =>
      format.dateTime(timestampToDate(at), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),

    /** An instant's time of day alone — `08:14` — for one whose day is already said. */
    time: (at: Timestamp) =>
      format.dateTime(timestampToDate(at), { hour: '2-digit', minute: '2-digit' }),

    /**
     * A day within its month, as a row's meta line draws it — `05 dez`,
     * `Jul 01`. The day and month parts only, in the locale's order, without
     * the joining `de` or the abbreviation dot, as `monthShort` does.
     */
    dayShort: (date: IsoDate) =>
      intl.dayShort
        .formatToParts(isoDateToDate(date))
        .filter((part) => part.type === 'day' || part.type === 'month')
        .map((part) => part.value.replace('.', ''))
        .join(' '),

    /** A calendar day in full — weekday included — for a screen reader naming one day of many. */
    dateFull: (date: IsoDate) => format.dateTime(isoDateToDate(date), { dateStyle: 'full' }),

    /**
     * A weekday's short name for a calendar column — `Sun`, `dom` — with the
     * abbreviation dot some locales add dropped, as the design draws it.
     */
    weekdayShort: (date: IsoDate) =>
      format.dateTime(isoDateToDate(date), { weekday: 'short' }).replace('.', ''),

    /** A weekday's full name — the `abbr` a screen reader reads for a calendar column. */
    weekdayLong: (date: IsoDate) => format.dateTime(isoDateToDate(date), { weekday: 'long' }),

    /**
     * A whole percent, 0 to 100, as the locale writes one — `65%`, `65 %`.
     * The caller has already rounded (`wholePercent`), so no digits follow.
     */
    percent: (whole: number) =>
      format.number(whole / 100, { style: 'percent', maximumFractionDigits: 0 }),

    /** A change as a whole percent with its sign — `+12%`, `-8%`, `0%`. Already rounded, as above. */
    percentChange: (whole: number) =>
      format.number(whole / 100, {
        style: 'percent',
        maximumFractionDigits: 0,
        signDisplay: 'exceptZero',
      }),

    /** Words joined as the locale lists them — `name and day`, `nome e dia`. */
    list: (items: readonly string[]) => format.list(items, { type: 'conjunction' }),
  }
}
