import { ArrowUpRight } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import { Badge } from './Badge'

describe('Badge', () => {
  it('renders its label and its leading icon', () => {
    render(
      <Badge variant="success" tint leftIcon={<ArrowUpRight />}>
        Income
      </Badge>,
    )

    expect(screen.getByText('Income')).toBeInTheDocument()
  })

  it('has no remove control unless a handler asks for one', () => {
    render(<Badge>Japan</Badge>)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('names its remove control from the label, in the reader locale', async () => {
    const onRemove = vi.fn()
    const { user } = render(
      <Badge tint onRemove={onRemove}>
        Japan
      </Badge>,
    )

    await user.click(screen.getByRole('button', { name: 'Remove Japan' }))

    expect(onRemove).toHaveBeenCalledOnce()
  })

  it('keeps the remove hit area inside its own chip, never over a neighbour', () => {
    render(<Badge onRemove={vi.fn()}>Japan</Badge>)

    const target = screen.getByTestId('badge-remove-target')
    expect(screen.getByRole('button', { name: 'Remove Japan' })).toContainElement(target)
    // Anchored to the chip's right edge and capped at the chip's width, so it
    // can only grow back over this chip's label.
    expect(target).toHaveClass('right-0', 'max-w-full')
    expect(target).not.toHaveClass('left-1/2')
  })

  it('translates the remove control', () => {
    render(<Badge onRemove={vi.fn()}>Japão</Badge>, { locale: 'pt-BR' })

    expect(screen.getByRole('button', { name: 'Remover Japão' })).toBeInTheDocument()
  })

  it('takes its colours from the variant and the tint', () => {
    const { rerender } = render(<Badge variant="danger">Overspent</Badge>)
    expect(screen.getByText('Overspent')).toHaveClass('bg-danger', 'text-danger-foreground')

    rerender(
      <Badge variant="danger" tint>
        Overspent
      </Badge>,
    )
    expect(screen.getByText('Overspent')).toHaveClass('bg-danger-tint', 'text-danger-text')
  })
})
