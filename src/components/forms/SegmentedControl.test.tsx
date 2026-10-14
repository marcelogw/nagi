import { describe, expect, it, vi } from 'vitest'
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
})
