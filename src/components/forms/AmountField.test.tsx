import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { render, screen } from '@/test/render'
import { ZERO_CENTS, type Cents, type ParsedAmount } from '@/domain/money'
import { AmountField } from './AmountField'

/** The field is controlled, so a test needs the state its real caller holds. */
function Harness({
  initial = ZERO_CENTS,
  onChange,
  expose,
}: {
  initial?: Cents | null
  onChange?: (parsed: ParsedAmount) => void
  expose?: (set: (value: Cents | null) => void) => void
}) {
  const [value, setValue] = useState<Cents | null>(initial)
  expose?.(setValue)

  return (
    <AmountField
      label="Amount"
      value={value}
      onChange={(parsed) => {
        setValue(parsed.status === 'valid' ? parsed.cents : null)
        onChange?.(parsed)
      }}
    />
  )
}

describe('AmountField', () => {
  it('reports integer cents, never a float', async () => {
    const onChange = vi.fn()
    const { user } = render(<Harness onChange={onChange} />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    await user.type(input, '742.30')

    expect(onChange).toHaveBeenLastCalledWith({ status: 'valid', cents: 74230 })
  })

  it('reads the grouping of the reader locale, not a guess', async () => {
    const onChange = vi.fn()
    const { user } = render(<Harness onChange={onChange} />, { locale: 'pt-BR' })

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    await user.type(input, '1.234')

    expect(onChange).toHaveBeenLastCalledWith({ status: 'valid', cents: 123400 })
  })

  it('reports empty and garbage as such, never as zero', async () => {
    const onChange = vi.fn()
    const { user } = render(<Harness onChange={onChange} />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    expect(onChange).toHaveBeenLastCalledWith({ status: 'empty' })

    await user.type(input, 'abc')
    expect(onChange).toHaveBeenLastCalledWith({ status: 'invalid' })
  })

  it('keeps the currency symbol outside the editable text', async () => {
    const { user } = render(<Harness initial={null} />)

    const input = screen.getByLabelText('Amount')
    expect(input).toHaveValue('')
    expect(input).toHaveAttribute('placeholder', '0.00')
    expect(screen.getByText('R$')).toBeInTheDocument()

    await user.type(input, '1234.5')
    expect(input).toHaveValue('1234.5')

    await user.tab()
    expect(input).toHaveValue('1,234.50')
  })

  it('shows a value changed from outside even while focused', async () => {
    let set: (value: Cents | null) => void = () => {}
    const { user } = render(<Harness expose={(setter) => (set = setter)} />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    await user.type(input, '12')
    expect(input).toHaveFocus()

    act(() => set(5000 as Cents))
    expect(input).toHaveValue('50.00')
  })

  it('does not undo typing when the parent keeps its last valid amount', async () => {
    function KeepsLastValid() {
      const [value, setValue] = useState<Cents | null>(5000 as Cents)
      return (
        <AmountField
          label="Amount"
          value={value}
          onChange={(parsed) => {
            if (parsed.status === 'valid') setValue(parsed.cents)
          }}
        />
      )
    }
    const { user } = render(<KeepsLastValid />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    expect(input).toHaveValue('')
    await user.type(input, '1,')
    expect(input).toHaveValue('1,')
  })

  it('keeps invalid text on screen after leaving the field', async () => {
    const { user } = render(<Harness />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    await user.type(input, '12.345')
    await user.tab()

    expect(input).toHaveValue('12.345')
  })

  it('offers no hundredths step and no autocomplete', () => {
    render(<Harness />)

    const input = screen.getByLabelText('Amount')
    expect(input).toHaveAttribute('inputmode', 'decimal')
    expect(input).toHaveAttribute('autocomplete', 'off')
    expect(input).not.toHaveAttribute('step')
    expect(input).not.toHaveAttribute('type', 'number')
  })

  it('announces an error and marks the field invalid', () => {
    render(<AmountField label="Amount" value={ZERO_CENTS} onChange={vi.fn()} error="Too large" />)

    expect(screen.getByLabelText('Amount')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Too large')
  })
})
