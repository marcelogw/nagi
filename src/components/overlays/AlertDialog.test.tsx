import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './AlertDialog'

function Confirm({ onConfirm, size }: { onConfirm: () => void; size?: 'default' | 'sm' }) {
  const [open, setOpen] = useState(true)

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent size={size}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this category?</AlertDialogTitle>
          <AlertDialogDescription>Market will be removed.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

describe('overlays/AlertDialog', () => {
  it('names the alertdialog by its title and describes it by its description', () => {
    render(<Confirm onConfirm={() => {}} />)

    expect(
      screen.getByRole('alertdialog', { name: 'Delete this category?' }),
    ).toHaveAccessibleDescription('Market will be removed.')
  })

  it('draws the panel in glass and the scrim flat', () => {
    render(<Confirm onConfirm={() => {}} />)

    expect(screen.getByRole('alertdialog')).toHaveClass('glass-panel')

    const overlay = document.querySelector('[data-slot="alert-dialog-overlay"]')
    expect(overlay).toHaveClass('bg-scrim')
    expect(overlay?.className).not.toMatch(/blur|glass/)
  })

  it('carries its size for the vendored parts to lay out by', () => {
    render(<Confirm onConfirm={() => {}} size="sm" />)

    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveAttribute('data-size', 'sm')
    expect(dialog).toHaveClass('max-w-xs')
  })

  it('offers no close button — it is answered, not dismissed', () => {
    render(<Confirm onConfirm={() => {}} />)

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()
  })

  it('keeps focus inside, starting on the cancel action', async () => {
    const { user } = render(<Confirm onConfirm={() => {}} />)
    const dialog = screen.getByRole('alertdialog')

    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus()
    for (let i = 0; i < 4; i++) {
      await user.tab()
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    }
  })

  it('fires the action and closes', async () => {
    const onConfirm = vi.fn()
    const { user } = render(<Confirm onConfirm={onConfirm} />)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
