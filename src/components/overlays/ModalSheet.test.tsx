import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import { ModalSheet } from './ModalSheet'

describe('ModalSheet', () => {
  function renderSheet(onOpenChange = vi.fn()) {
    return {
      onOpenChange,
      ...render(
        <ModalSheet
          open
          onOpenChange={onOpenChange}
          title="New entry"
          description="Record it."
          footer={<button type="button">Save</button>}
          compactFooter={<button type="button">Save entry</button>}
        >
          <input aria-label="Amount" />
        </ModalSheet>,
      ),
    }
  }

  it('is a dialog named by its title, with both shapes’ footers in the markup', () => {
    renderSheet()

    const dialog = screen.getByRole('dialog', { name: 'New entry' })
    expect(dialog).toHaveAccessibleDescription('Record it.')
    // CSS shows one per breakpoint; both are rendered.
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeInTheDocument()
  })

  it('closes from its ✕ and from Escape', async () => {
    const { user, onOpenChange } = renderSheet()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)

    onOpenChange.mockClear()
    await user.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('draws no footer when it is given none, and puts a leading node before the title', () => {
    render(
      <ModalSheet
        open
        onOpenChange={vi.fn()}
        title="Rent"
        description="Details."
        leading={<span data-testid="tile" />}
      >
        <p>Body</p>
      </ModalSheet>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Rent' })
    expect(dialog.querySelector('footer')).toBeNull()
    expect(screen.getByTestId('tile').nextElementSibling).toHaveTextContent('Rent')
  })

  it('focuses the field it is pointed at on open, instead of the ✕', () => {
    function Pointed() {
      const ref = useRef<HTMLInputElement>(null)
      return (
        <ModalSheet open onOpenChange={vi.fn()} title="Goal" description="Edit." initialFocus={ref}>
          <input aria-label="Name" />
          <input aria-label="Deadline" ref={ref} />
        </ModalSheet>
      )
    }
    render(<Pointed />)

    expect(screen.getByRole('textbox', { name: 'Deadline' })).toHaveFocus()
  })
})
