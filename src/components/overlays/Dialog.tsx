import type { ComponentProps } from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { useFocusReturn } from '@/hooks/use-focus-return'
import { cn } from '@/lib/utils'

/**
 * The modal dialog, in glass.
 *
 * Composes Radix directly instead of restyling src/components/ui/dialog.tsx:
 * that file is shadcn CLI output and is not edited by hand (guard-write.mjs).
 * Only the two layers that look different live here — the scrim and the
 * panel. Header, footer, title and description carry no surface, so they are
 * the vendored ones, re-exported so a screen imports one module.
 *
 * Never taller than the screen: the child that can scroll (`min-h-0
 * overflow-y-auto`) gives way, so the title, the ✕ and the footer stay put.
 *
 * The scrim is the flat --scrim token, never blurred; the panel is the one
 * glass-panel surface. See "Glass is for floating layers only" in the design
 * skill before adding glass anywhere else.
 */
export {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'

export function DialogContent({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof DialogPrimitive.Content>, 'onOpenAutoFocus' | 'onCloseAutoFocus'>) {
  const t = useTranslations('dialog')
  const focus = useFocusReturn()

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-scrim state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
      />
      {/* inset-x-4 + mx-auto + max-w-lg: the full width less a 16px gutter on a
          phone, capped on anything wider — centred without a translate on X. */}
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onOpenAutoFocus={focus.remember}
        onCloseAutoFocus={focus.giveBack}
        className={cn(
          'fixed inset-x-4 top-1/2 z-50 mx-auto flex max-h-(--modal-max-height) max-w-lg -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg border p-6 glass-panel state-open:animate-modal-in state-closed:animate-modal-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast outline-none',
          className,
        )}
        {...props}
      >
        {children}
        {/* 44px below the breakpoint, 40px above: the touch-target floor. */}
        <DialogPrimitive.Close
          data-slot="dialog-close"
          className="absolute top-2 right-2 flex size-touch items-center justify-center rounded-sm text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none wide:size-10"
        >
          <XIcon aria-hidden className="size-icon-sm" />
          <span className="sr-only">{t('close')}</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
