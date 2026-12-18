import { describe, expect, it, vi } from 'vitest'
import { Repeat, Trash2 } from 'lucide-react'
import { render, screen } from '@/test/render'
import { ConfirmAction, ConfirmDialog } from './ConfirmDialog'

describe('ConfirmDialog', () => {
  it('asks its question with a Cancel button beside the answer', async () => {
    const onOpenChange = vi.fn()
    const onConfirm = vi.fn()
    const { user } = render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        icon={Trash2}
        tone="danger"
        title="Delete entry?"
        message="This removes it."
        cancel={{ placement: 'footer', label: 'Cancel' }}
      >
        <ConfirmAction variant="destructive" onClick={onConfirm}>
          Delete
        </ConfirmAction>
      </ConfirmDialog>,
    )

    const dialog = screen.getByRole('alertdialog', { name: 'Delete entry?' })
    expect(dialog).toHaveAccessibleDescription('This removes it.')

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('puts the way out in the corner when both buttons are answers', async () => {
    const onOpenChange = vi.fn()
    const { user } = render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        icon={Repeat}
        tone="primary"
        title="Save the change?"
        message="From here on."
        cancel={{ placement: 'corner', label: 'Cancel' }}
      >
        <ConfirmAction variant="outline">Only December</ConfirmAction>
        <ConfirmAction>December onwards</ConfirmAction>
      </ConfirmDialog>,
    )

    // Two answers and the corner ✕, named Cancel.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cancel',
      'Only December',
      'December onwards',
    ])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
