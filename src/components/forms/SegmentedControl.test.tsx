import { describe, expect, it, vi } from 'vitest'
import { Repeat } from 'lucide-react'
import { render, screen } from '@/test/render'
import { SegmentedControl } from './SegmentedControl'

const OPTIONS = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
] as const

describe('SegmentedControl', () => {
  it('is a named radio group with the current value checked', () => {
    render(<SegmentedControl options={OPTIONS} value="b" onChange={() => {}} label="Pick" />)

    expect(screen.getByRole('radiogroup', { name: 'Pick' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Beta' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Alpha' })).not.toBeChecked()
  })

  it('reports the segment the user picks', async () => {
    const onChange = vi.fn()
    const { user } = render(
      <SegmentedControl options={OPTIONS} value="b" onChange={onChange} label="Pick" />,
    )

    await user.click(screen.getByText('Alpha'))

    expect(onChange).toHaveBeenCalledWith('a')
  })

  it('draws an option icon beside its label, out of the accessible name', () => {
    render(
      <SegmentedControl
        options={[
          { value: 'once', label: 'Once' },
          { value: 'monthly', label: 'Monthly', icon: Repeat, tone: 'primary' },
        ]}
        value="once"
        onChange={() => {}}
        label="Repeat"
      />,
    )

    const monthly = screen.getByRole('radio', { name: 'Monthly' })
    const icon = monthly.closest('label')?.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    // Not chosen, a tinted segment keeps its meaning in the icon.
    expect(icon).toHaveClass('text-primary')
  })
})
