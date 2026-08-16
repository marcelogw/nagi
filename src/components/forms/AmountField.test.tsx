import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import { ZERO_CENTS, type Cents } from '@/domain/money'
import { AmountField } from './AmountField'

/** The field is controlled, so a test needs the state its real caller holds. */
function Harness({ onChange }: { onChange?: (value: Cents) => void }) {
  const [value, setValue] = useState<Cents>(ZERO_CENTS)

  return (
    <AmountField
      label="Amount"
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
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
    await user.type(input, '742,30')

    expect(onChange).toHaveBeenLastCalledWith(74230)
  })

  it('shows exactly what was typed while editing, and the formatted amount after', async () => {
    const { user } = render(<Harness />)

    const input = screen.getByLabelText('Amount')
    await user.clear(input)
    await user.type(input, '1234,5')
    expect(input).toHaveValue('1234,5')

    await user.tab()
    expect(input).toHaveValue('R$1,234.50')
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
