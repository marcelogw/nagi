import type { ComponentProps } from 'react'
import { AlertDialog as AlertDialogPrimitive } from 'radix-ui'
import { useFocusReturn } from '@/hooks/use-focus-return'
import { cn } from '@/lib/utils'

/**
 * The confirmation dialog, in glass. Same reasoning as ./Dialog.tsx: Radix
 * composed directly so src/components/ui/ stays CLI output, with only the scrim
 * and the panel defined here and everything without a surface re-exported.
 *
 * Never taller than the screen: a child that can scroll (`min-h-0
 * overflow-y-auto`) gives way first, which keeps the answers in sight; without
 * one the whole panel scrolls.
 *
 * No close button, on purpose — an alert dialog is answered, not dismissed.
 */
export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'

export function AlertDialogContent({
  className,
  size = 'default',
  fallbackFocus,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof AlertDialogPrimitive.Content> & {
  size?: 'default' | 'sm'
  /** Where focus goes on close when the answer removed what opened the dialog. */
  fallbackFocus?: (() => HTMLElement | null) | undefined
}) {
  const focus = useFocusReturn(fallbackFocus)

  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay
        data-slot="alert-dialog-overlay"
        className="fixed inset-0 z-50 bg-scrim state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
      />
      {/* group/alert-dialog-content and data-size are what the vendored header,
          footer and title read to lay themselves out — keep both. */}
      <AlertDialogPrimitive.Content
        data-slot="alert-dialog-content"
        data-size={size}
        onOpenAutoFocus={(event) => {
          focus.remember()
          onOpenAutoFocus?.(event)
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event)
          focus.giveBack(event)
        }}
        className={cn(
          'group/alert-dialog-content fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-(--modal-max-height) -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border p-6 glass-panel state-open:animate-modal-in state-closed:animate-modal-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast',
          size === 'sm' ? 'max-w-xs' : 'max-w-lg',
          className,
        )}
        {...props}
      />
    </AlertDialogPrimitive.Portal>
  )
}
