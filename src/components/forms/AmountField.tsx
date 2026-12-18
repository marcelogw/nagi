import { useRef, useState } from 'react'
import { Input } from '@/components/forms/Input'
import { parseAmount, type Cents, type ParsedAmount } from '@/domain/money'
import { useFormatters } from '@/i18n/formatters'

type AmountFieldProps = {
  /** Already translated — the field takes no namespace of its own, the screen that uses it does. */
  label: string
  /** `null` is "no amount": the field is blank. */
  value: Cents | null
  /**
   * Every keystroke, parsed. Empty and invalid arrive as such, never as zero —
   * the screen decides whether an empty field is allowed and words the error.
   */
  onChange: (parsed: ParsedAmount) => void
  /** Error message. Present means invalid; the field goes `--danger` and announces it. */
  error?: string
  /** Shown while blank. Defaults to zero in the locale's shape (`0,00`), per the design. */
  placeholder?: string
  id?: string
  testId?: string
}

/** The parsed amount's value as this field's `value` would hold it. */
function valueOf(parsed: ParsedAmount): Cents | null {
  return parsed.status === 'valid' ? parsed.cents : null
}

/**
 * The money input, in integer cents on both sides of its boundary.
 *
 * The currency symbol is the design's `prefix`, outside the editable text, so
 * nobody has to type around it or can delete it; the editable part is the bare
 * number in the reader's locale (`1.234,50`).
 *
 * It holds the raw text the user is typing rather than a formatted value:
 * reformatting mid-keystroke moves the caret, and a field that fights the
 * person filling it in is the reason people abandon a form. The formatted
 * number reappears once the field is left — or as soon as `value` changes from
 * outside (a reset, a different entry loaded) while it is focused: the typed
 * text is only kept while it is what `value` came from.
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
  placeholder,
  id,
  testId = 'amount',
}: AmountFieldProps) {
  const format = useFormatters()

  // Null means "not being edited", so the field shows the formatted amount.
  // While it holds a string, that string is exactly what was typed.
  const [typed, setTyped] = useState<string | null>(null)
  // The value the typed text produced. When `value` stops matching it, the
  // change came from outside and the typed text no longer describes it.
  const emitted = useRef<Cents | null>(value)
  const editing = typed !== null && emitted.current === value

  return (
    <Input
      id={id}
      data-testid={testId}
      label={label}
      prefix={format.currencySymbol}
      placeholder={placeholder ?? format.amountInput(0)}
      hint={error}
      invalid={error !== undefined}
      className="numeric text-right"
      inputMode="decimal"
      autoComplete="off"
      value={editing ? typed : value === null ? '' : format.amountInput(value)}
      onChange={(event) => {
        const parsed = parseAmount(event.target.value, format.decimalSeparator)
        emitted.current = valueOf(parsed)
        setTyped(event.target.value)
        onChange(parsed)
      }}
      onBlur={() => setTyped(null)}
    />
  )
}
