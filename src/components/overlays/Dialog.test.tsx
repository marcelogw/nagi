import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@/test/render'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './Dialog'

function Form() {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger>Open</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New category</DialogTitle>
          <DialogDescription>Pick a name, a colour and an icon.</DialogDescription>
        </DialogHeader>
        <input aria-label="Name" />
        <DialogFooter>
          <button type="button">Save</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

async function openForm() {
  const rendered = render(<Form />)
  await rendered.user.click(screen.getByRole('button', { name: 'Open' }))
  return rendered
}

describe('overlays/Dialog', () => {
  it('names the dialog by its title and describes it by its description', async () => {
    await openForm()

    expect(screen.getByRole('dialog', { name: 'New category' })).toHaveAccessibleDescription(
      'Pick a name, a colour and an icon.',
    )
  })

  it('draws the panel in glass and the scrim flat', async () => {
    await openForm()

    expect(screen.getByRole('dialog')).toHaveClass('glass-panel')

    const overlay = document.querySelector('[data-slot="dialog-overlay"]')
    expect(overlay).toHaveClass('bg-scrim')
    expect(overlay?.className).not.toMatch(/blur|glass/)
  })

  it('closes on a close button labelled from the messages', async () => {
    const { user } = await openForm()

    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps focus inside the dialog while it is open', async () => {
    const { user } = await openForm()
    const dialog = screen.getByRole('dialog')

    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    for (let i = 0; i < 5; i++) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
  })

  it('returns focus to the trigger on Escape', async () => {
    const { user } = await openForm()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
  })
})
