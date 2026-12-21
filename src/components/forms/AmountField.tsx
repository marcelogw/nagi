import { useState, type Ref } from 'react'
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
  /** The `<input>` itself — for a dialog that opens with focus on the amount. */
  ref?: Ref<HTMLInputElement>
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
 * number reappears once the field is left (unless the text is not an amount:
 * that stays, to be fixed) — or as soon as `value` changes from outside while
 * it is focused. A reset to the value the field already reports cannot be
 * told apart from no change; remount the field with a `key` for that.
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
  ref,
}: AmountFieldProps) {
  const format = useFormatters()

  // Null means "not being edited", so the field shows the formatted amount.
  // While it holds a string, that string is exactly what was typed.
  const [typed, setTyped] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  // The value this field's own last keystroke produced, and the last `value`
  // it saw. A new `value` that is not the one a keystroke produced came from
  // outside — a reset, another entry loaded — and replaces the typed text. A
  // parent that ignores a keystroke (keeps its last valid amount while the
  // field is cleared) leaves `value` unchanged, so the typing is not undone.
  const [emitted, setEmitted] = useState<Cents | null>(value)
  const [seen, setSeen] = useState<Cents | null>(value)
  if (value !== seen) {
    setSeen(value)
    if (value !== emitted) {
      setTyped(null)
      setInvalid(false)
    }
  }

  return (
    <Input
      ref={ref}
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
      value={typed ?? (value === null ? '' : format.amountInput(value))}
      onChange={(event) => {
        const parsed = parseAmount(event.target.value, format.decimalSeparator)
        setEmitted(valueOf(parsed))
        setInvalid(parsed.status === 'invalid')
        setTyped(event.target.value)
        onChange(parsed)
      }}
      // Invalid text stays as typed after leaving the field, next to its
      // error, so there is something to fix rather than a blank.
      onBlur={() => {
        if (!invalid) setTyped(null)
      }}
    />
  )
}
