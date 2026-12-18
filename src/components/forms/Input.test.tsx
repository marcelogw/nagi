import { describe, expect, it } from 'vitest'
import { render, screen } from '@/test/render'
import { Input } from './Input'

describe('Input', () => {
  it('labels the field, so the label reaches it', async () => {
    const { user } = render(<Input label="Name" />)

    const input = screen.getByLabelText('Name')
    await user.type(input, 'Groceries')

    expect(input).toHaveValue('Groceries')
  })

  it('gives two fields distinct ids without either caller supplying one', () => {
    render(
      <>
        <Input label="First" />
        <Input label="Second" />
      </>,
    )

    expect(screen.getByLabelText('First').id).not.toBe(screen.getByLabelText('Second').id)
  })

  it('ties the hint to the input for a screen reader', () => {
    render(<Input label="Email" hint="We never share it." />)

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('We never share it.')
  })

  it('keeps a caller-supplied description alongside its own hint', () => {
    render(<Input label="Amount" hint="Required" aria-describedby="help" />)

    const describedBy = screen.getByLabelText('Amount').getAttribute('aria-describedby')
    expect(describedBy?.split(' ')).toEqual(['help', expect.stringMatching(/-hint$/)])
  })

  it('marks an invalid field and announces its error', () => {
    render(<Input label="Email" invalid hint="Invalid email" />)

    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email')
  })

  it('renders the prefix outside the editable value', async () => {
    const { user } = render(<Input label="Amount" prefix="R$" />)

    await user.type(screen.getByLabelText('Amount'), '12')

    expect(screen.getByLabelText('Amount')).toHaveValue('12')
    expect(screen.getByText('R$')).toBeInTheDocument()
  })
})
