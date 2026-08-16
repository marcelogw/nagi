import { describe, expect, it } from 'vitest'
import { render, screen } from '@/test/render'
import type { Cents } from '@/domain/money'
import { MoneyText } from './MoneyText'

const cents = (value: number) => value as Cents

describe('MoneyText', () => {
  it('formats integer cents through the app formatter', () => {
    const { container } = render(<MoneyText value={cents(428050)} />)

    expect(container).toHaveTextContent('R$4,280.50')
  })

  it('sets the cents apart from the integer part', () => {
    render(<MoneyText value={cents(74230)} />)

    // The decimal separator travels with the cents, so the two halves can be
    // styled independently without the caller reassembling a string.
    expect(screen.getByText('.30')).toBeInTheDocument()
  })

  it('shows the sign only when asked', () => {
    const { container, rerender } = render(<MoneyText value={cents(650000)} />)
    expect(container).not.toHaveTextContent('+')

    rerender(<MoneyText value={cents(650000)} signed />)
    expect(container).toHaveTextContent('+R$6,500.00')
  })

  it('translates the amount, not just its digits', () => {
    const { container } = render(<MoneyText value={cents(428050)} />, { locale: 'pt-BR' })

    expect(container).toHaveTextContent('R$ 4.280,50')
  })
})
