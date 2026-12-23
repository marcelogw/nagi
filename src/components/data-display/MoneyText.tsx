import { cn } from '@/lib/utils'
import type { Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'

/** Income in its teal, an expense in the body colour, money put away in the primary's text tone. */
export type MoneyTone = 'income' | 'expense' | 'savings'

type MoneyTextProps = {
  /** Integer cents. Never a float and never a pre-formatted string. */
  value: Cents
  /** What the amount *is*, which is what decides its colour. */
  tone?: MoneyTone
} & (
  | {
      /** Always show the sign, so an income reads `+` rather than merely lacking a `−`. */
      signed?: boolean
      whole?: false
    }
  | {
      /** Round to whole units, with no cents: a total read at a glance, not an entry to check. */
      whole: true
      signed?: never
    }
)

/**
 * An amount, rendered.
 *
 * The one contract that does not cross over from the design repo: its
 * `MoneyText.d.ts` takes a signed float and a `locale`/`currency` pair, and
 * ours takes `Cents` and reads both settings from the app. Money is an integer
 * everywhere it is stored, passed or calculated; it becomes text exactly once,
 * here, through `useFormatters()`.
 *
 * There is no `size` prop either. The design's is "any CSS length", which is an
 * arbitrary value by another name — the size comes from whatever type role the
 * caller sets on the surrounding element, and this span inherits it.
 *
 * Tabular figures so columns of amounts line up by contract rather than by
 * luck, and `--font-sans` explicitly: Nunito carries no `tnum`, so an amount
 * that inherited the heading family would align by accident (see the note in
 * `tokens/typography.css`).
 *
 * The cents are quieter than the integer part by size alone. The specimen also
 * fades them, and that takes them under AA contrast at small sizes, so they
 * keep the amount's full colour (`docs/decisions.md`). An expense is `--foreground`, never red and
 * never `--expense`: that token is a data-viz slate for fills, unreadable as
 * text. Red on a grocery bill would turn ordinary spending into an error.
 */
export function MoneyText({ value, signed = false, whole = false, tone }: MoneyTextProps) {
  const format = useFormatters()
  const { main, fraction, trailing } = whole
    ? { main: format.currencyWhole(value), fraction: '', trailing: '' }
    : format.currencyParts(value, { signed })

  return (
    <span
      className={cn(
        'numeric font-sans whitespace-nowrap',
        tone === 'income' && 'text-success-text',
        tone === 'expense' && 'text-foreground',
        tone === 'savings' && 'text-primary-text',
      )}
    >
      {main}
      {fraction ? <small>{fraction}</small> : null}
      {trailing}
    </span>
  )
}
