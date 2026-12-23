import { useRef, type ReactNode, type RefObject } from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { cn } from '@/lib/utils'

type ModalSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Required: it is the dialog's accessible name as well as its heading. */
  title: string
  /** Read by screen readers only; neither drawn shape shows one. */
  description: string
  /**
   * The modal's footer, from the breakpoint up — Cancelar and Salvar. Omit it,
   * with `compactFooter`, for a panel that only shows: the info panel draws
   * none, and its ✕ closes it.
   */
  footer?: ReactNode
  /** The sheet's footer, below the breakpoint — one full-width action. */
  compactFooter?: ReactNode
  /** Drawn before the title — the info panel's category tile. */
  leading?: ReactNode
  /** A line drawn under the title — the contribution's "R$ x of R$ y · R$ z to go". */
  subtitle?: ReactNode
  /**
   * The field focus lands on when the dialog opens. Left out, Radix's own
   * choice: the first focusable element, which is the ✕.
   */
  initialFocus?: RefObject<HTMLElement | null>
  /**
   * Where focus goes on close when the element that opened the dialog is
   * gone — a button the save itself removed. Left out, focus is lost to the body.
   */
  fallbackFocus?: () => HTMLElement | null
  children: ReactNode
  'data-testid'?: string
}

/**
 * The "Novo lançamento" overlay in both of its drawn shapes
 * (`overlays.card.html`): a bottom sheet with a grip below the breakpoint, a
 * centred 456px modal from it up. One Radix dialog, so the focus trap, Escape
 * and the accessible name are the same in both.
 *
 * The switch is CSS, on the `wide:` variant — the one breakpoint the shell
 * already switches its layout on. Reading the viewport in JavaScript would be
 * a second definition of the breakpoint, free to disagree with the first; and
 * a sheet and a modal swapped by a hook would remount the form, losing what
 * was typed, if the window crossed the line while it was open.
 *
 * Both footers are rendered and one is hidden, because the two shapes draw
 * different actions — the phone has one full-width save and no Cancelar,
 * since the grip, the ✕ and the scrim already close it.
 */
export function ModalSheet({
  open,
  onOpenChange,
  title,
  description,
  footer,
  compactFooter,
  leading,
  subtitle,
  initialFocus,
  fallbackFocus,
  children,
  'data-testid': testId,
}: ModalSheetProps) {
  const t = useTranslations('dialog')
  // Same reason as `Sheet`: the opener is usually not a Radix trigger, so focus
  // goes back to it by hand.
  const opener = useRef<HTMLElement | null>(null)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast" />
        <DialogPrimitive.Content
          data-testid={testId}
          onOpenAutoFocus={(event) => {
            // Opened by a link, nothing had focus: the body is no opener.
            opener.current =
              document.activeElement instanceof HTMLElement &&
              document.activeElement !== document.body
                ? document.activeElement
                : null
            if (initialFocus?.current) {
              event.preventDefault()
              initialFocus.current.focus()
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (opener.current?.isConnected) opener.current.focus()
            // The fallback may be far from where the reader was: the page stays put.
            else fallbackFocus?.()?.focus({ preventScroll: true })
          }}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-(--sheet-max-height) flex-col gap-4 rounded-t-xl border border-x-0 border-b-0 px-5 pt-2 pb-5 glass-panel outline-none state-open:animate-sheet-in-bottom state-closed:animate-sheet-out-bottom motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast wide:inset-x-4 wide:top-1/2 wide:bottom-auto wide:mx-auto wide:max-h-(--modal-max-height) wide:max-w-(--modal-width) wide:-translate-y-1/2 wide:gap-0 wide:rounded-xl wide:border-x wide:border-b wide:p-0 wide:state-open:animate-modal-in wide:state-closed:animate-modal-out wide:motion-reduce:state-open:animate-fade-in-fast wide:motion-reduce:state-closed:animate-fade-out-fast"
        >
          <span
            aria-hidden
            className="h-1 w-9 shrink-0 self-center rounded-full bg-border-strong wide:hidden"
          />

          <header
            className={cn(
              'flex shrink-0 items-center wide:px-5 wide:pt-5 wide:pb-4',
              leading ? 'gap-3' : 'gap-4',
            )}
          >
            {leading}
            {subtitle !== undefined ? (
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <DialogPrimitive.Title className="font-heading text-subhead font-bold text-foreground">
                  {title}
                </DialogPrimitive.Title>
                {subtitle}
              </div>
            ) : (
              <DialogPrimitive.Title className="min-w-0 flex-1 font-heading text-subhead font-bold text-foreground">
                {title}
              </DialogPrimitive.Title>
            )}
            <DialogPrimitive.Description className="sr-only">
              {description}
            </DialogPrimitive.Description>
            {/* 44px below the breakpoint, 40px above: the touch-target floor. */}
            <DialogPrimitive.Close className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-md text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none wide:size-10">
              <XIcon aria-hidden className="size-icon-sm" />
              <span className="sr-only">{t('close')}</span>
            </DialogPrimitive.Close>
          </header>

          <div
            className={cn(
              '-mx-1 min-h-0 flex-1 overflow-y-auto px-1 wide:mx-0 wide:px-5',
              footer !== undefined ? 'wide:pb-2' : 'wide:pb-5',
            )}
          >
            {children}
          </div>

          {compactFooter !== undefined ? (
            <footer className="flex shrink-0 flex-col wide:hidden">{compactFooter}</footer>
          ) : null}
          {footer !== undefined ? (
            <footer className="hidden shrink-0 justify-end gap-3 px-5 pt-4 pb-5 wide:flex">
              {footer}
            </footer>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
