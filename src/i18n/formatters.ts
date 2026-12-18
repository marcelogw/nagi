import { useFormatter, useLocale } from 'use-intl'
import { monthToDate, type Month } from '@/domain/month'
import { useSettingsStore } from '@/stores/settings-store'

/**
 * The app's formatters, with locale and currency already bound.
 *
 * A hook and only a hook, deliberately. The predecessor exported
 * `formatCurrency(value, locale = 'pt-BR')`, and all 36 call sites took the
 * default — the app rendered Brazilian currency to everyone, in every language,
 * and nothing failed. There is no way to reach a formatter here without being
 * inside the provider, so that class of call site cannot be written.
 */
export function useFormatters() {
  const format = useFormatter()
  const locale = useLocale()
  const currency = useSettingsStore((state) => state.currency)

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
     * `Intl.NumberFormat` is reached for directly because `use-intl` returns a
     * finished string and offers no `formatToParts`. The locale is the app's
     * own (`useLocale`), never the browser's — that distinction is the whole
     * reason this module exists.
     */
    currencyParts: (cents: number, { signed = false }: { signed?: boolean } = {}) => {
      const parts = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        signDisplay: signed ? 'always' : 'auto',
      }).formatToParts(cents / 100)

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

    /** The localised month name, via `monthToDate` — never `new Date(month)`. */
    month: (month: Month) =>
      format.dateTime(monthToDate(month), { year: 'numeric', month: 'long' }),
  }
}
