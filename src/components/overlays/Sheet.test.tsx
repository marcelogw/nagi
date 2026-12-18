import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@/test/render'
import { Sheet } from './Sheet'

type HarnessProps = {
  side?: 'right' | 'left' | 'bottom'
  description?: string
}

function Harness({ side, description }: HarnessProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        side={side}
        title="New entry"
        description={description}
        footer={<button type="button">Save</button>}
      >
        <input aria-label="Amount" />
      </Sheet>
    </>
  )
}

async function openSheet(props: HarnessProps = {}) {
  const rendered = render(<Harness {...props} />)
  await rendered.user.click(screen.getByRole('button', { name: 'Open' }))
  return rendered
}

describe('overlays/Sheet', () => {
  it('names the dialog by its title and describes it by its description', async () => {
    await openSheet({ description: 'Record income, an expense or what you saved.' })

    expect(screen.getByRole('dialog', { name: 'New entry' })).toHaveAccessibleDescription(
      'Record income, an expense or what you saved.',
    )
  })

  it('renders no description when none is given', async () => {
    await openSheet()

    expect(screen.getByRole('dialog', { name: 'New entry' })).not.toHaveAttribute(
      'aria-describedby',
    )
  })

  it('renders its body and its pinned footer', async () => {
    await openSheet()

    expect(screen.getByRole('textbox', { name: 'Amount' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument()
  })

  it('draws the panel in glass and the scrim flat', async () => {
    await openSheet()

    expect(screen.getByRole('dialog')).toHaveClass('glass-panel')
    const overlay = document.querySelector('[data-slot="sheet-overlay"]')
    expect(overlay).toHaveClass('bg-scrim')
    expect(overlay?.className).not.toMatch(/blur|glass/)
  })

  it.each(['right', 'left', 'bottom'] as const)('anchors to the %s edge', async (side) => {
    await openSheet({ side })

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('data-side', side)
    expect(dialog.className).toContain(`animate-sheet-in-${side}`)
  })

  it('anchors to the right by default', async () => {
    await openSheet()

    expect(screen.getByRole('dialog')).toHaveAttribute('data-side', 'right')
  })

  it('closes on a close button labelled from the messages, in the reader locale', async () => {
    const { user } = render(<Harness />, { locale: 'pt-BR' })
    await user.click(screen.getByRole('button', { name: 'Open' }))

    await user.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps focus inside the sheet while it is open', async () => {
    const { user } = await openSheet()
    const dialog = screen.getByRole('dialog')

    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    for (let i = 0; i < 5; i++) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
  })

  it('returns focus to what opened it on Escape', async () => {
    const { user } = await openSheet()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
  })
})
