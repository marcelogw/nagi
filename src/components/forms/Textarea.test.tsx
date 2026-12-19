import { describe, expect, it } from 'vitest'
import { render, screen } from '@/test/render'
import { Textarea } from './Textarea'

describe('Textarea', () => {
  it('is named by its label, suffix included, and takes typing', async () => {
    const { user } = render(<Textarea label="Note" labelSuffix="· optional" />)

    const field = screen.getByLabelText('Note · optional')
    await user.type(field, 'Birthday gift')

    expect(field).toHaveValue('Birthday gift')
  })

  it('gives two fields distinct ids', () => {
    render(
      <>
        <Textarea label="First" />
        <Textarea label="Second" />
      </>,
    )

    expect(screen.getByLabelText('First').id).not.toBe(screen.getByLabelText('Second').id)
  })
})
