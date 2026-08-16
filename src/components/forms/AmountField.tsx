import { useState } from 'react'
import { Input } from '@/components/forms/Input'
import { parseAmount, type Cents } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'

type AmountFieldProps = {
  /** Already translated — the field takes no namespace of its own, the screen that uses it does. */
  label: string
  value: Cents
  onChange: (value: Cents) => void
  /** Error message. Present means invalid; the field goes `--danger` and announces it. */
  error?: string
  id?: string
  testId?: string
}

/**
 * The money input, in integer cents on both sides of its boundary.
 *
 * It holds the raw text the user is typing rather than a formatted value:
 * reformatting mid-keystroke moves the caret, and a field that fights the
 * person filling it in is the reason people abandon a form. The formatted
 * amount reappears once the field is left, through `useFormatters()`.
 *
 * `parseAmount` is deliberately not inline — separators differ by locale, and
 * that is branching logic, which belongs in `src/domain/` with a test.
 *
 * Not a `type="number"`: the value is an integer count of cents, so there is
 * no hundredths step for a spinner to walk, and the browser's own increment
 * arrows would offer one. `inputMode="decimal"` gets the numeric keypad on a
 * phone without any of that, and `autoComplete="off"` keeps the browser from
 * proposing an amount it saw on some other site's form.
 */
export function AmountField({
  label,
  value,
  onChange,
  error,
  id,
  testId = 'amount',
}: AmountFieldProps) {
  const format = useFormatters()

  // Null means "not being edited", so the field shows the formatted amount.
  // While it holds a string, that string is exactly what was typed.
  const [typed, setTyped] = useState<string | null>(null)

  return (
    <Input
      id={id}
      data-testid={testId}
      label={label}
      hint={error}
      invalid={error !== undefined}
      className="numeric text-right"
      inputMode="decimal"
      autoComplete="off"
      value={typed ?? format.currency(value)}
      onChange={(event) => {
        setTyped(event.target.value)
        onChange(parseAmount(event.target.value))
      }}
      onBlur={() => setTyped(null)}
    />
  )
}
