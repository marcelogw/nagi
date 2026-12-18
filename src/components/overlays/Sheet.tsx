import { useRef, type ReactNode } from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { cn } from '@/lib/utils'

type SheetSide = 'right' | 'left' | 'bottom'

type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * The edge it is anchored to. A side sheet is the desktop panel; `bottom` is
   * the mobile form — the "Novo lançamento" flow is a `Dialog` above the 960px
   * breakpoint and this, from the bottom, below it. The screen picks; the
   * sheet does not read the viewport.
   */
  side?: SheetSide
  /** Required: it is the dialog's accessible name as well as its heading. */
  title: string
  description?: string
  /** Pinned under the body — the sheet's actions. */
  footer?: ReactNode
  children: ReactNode
}

const PANEL: Record<SheetSide, string> = {
  // Flush to the bottom edge, rounded only on the corners facing the app.
  bottom:
    'inset-x-0 bottom-0 max-h-(--sheet-max-height) gap-4 rounded-t-xl border-x-0 border-b-0 px-5 pt-2 pb-5 state-open:animate-sheet-in-bottom state-closed:animate-sheet-out-bottom',
  right:
    'inset-y-0 right-0 w-full max-w-(--sheet-width) rounded-l-xl border-y-0 border-r-0 state-open:animate-sheet-in-right state-closed:animate-sheet-out-right',
  left: 'inset-y-0 left-0 w-full max-w-(--sheet-width) rounded-r-xl border-y-0 border-l-0 state-open:animate-sheet-in-left state-closed:animate-sheet-out-left',
}

/**
 * An edge-anchored drawer over a dimmed page — `components/overlays/Sheet` in
 * the design repo, with the same DNA as `Dialog`.
 *
 * Composes Radix Dialog directly for the same reason `Dialog.tsx` does: the
 * vendored primitive is shadcn CLI output, not edited by hand, and only the
 * two layers that look different need writing. Radix brings the focus trap,
 * focus return, Escape and the `dialog` role with its title as the name.
 *
 * The panel is `glass-panel` — a sheet floats over scrolling content, which is
 * the one place glass belongs — and the scrim is the flat `--scrim`, never
 * blurred, overriding the artefact's `blur(2px)` (`docs/decisions.md`, "Glass
 * only on layers that float").
 *
 * The two shapes are the two artefacts. A side sheet follows `Sheet.jsx`: a
 * header and a footer pinned by rules, the body scrolling between them. The
 * bottom sheet follows `overlays.card.html`: a grip, the header and the body in
 * one padded column with no rules, the way it is drawn on the phone.
 */
export function Sheet({
  open,
  onOpenChange,
  side = 'right',
  title,
  description,
  footer,
  children,
}: SheetProps) {
  const t = useTranslations('dialog')
  const bottom = side === 'bottom'
  // Radix returns focus to its own Trigger, and a sheet is usually opened by
  // something that is not one — a row action, a button in a toolbar. Without
  // this, closing it drops focus on <body> and the keyboard user starts over.
  const opener = useRef<HTMLElement | null>(null)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-slot="sheet-overlay"
          className="fixed inset-0 z-50 bg-scrim state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
        />
        <DialogPrimitive.Content
          data-slot="sheet-content"
          data-side={side}
          onOpenAutoFocus={() => {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            opener.current?.focus()
          }}
          // Without a description Radix warns unless told there is none.
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex flex-col border glass-panel outline-none motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast',
            PANEL[side],
          )}
        >
          {bottom ? (
            <span
              aria-hidden
              className="h-1 w-9 shrink-0 self-center rounded-full bg-border-strong"
            />
          ) : null}

          <header
            className={cn(
              'flex shrink-0 items-start gap-4',
              bottom ? 'items-center' : 'border-b border-border p-5',
            )}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <DialogPrimitive.Title className="font-heading text-subhead font-bold text-foreground">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-body text-foreground-muted">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>

            {/* 44px below the breakpoint, 40px above: the touch-target floor. */}
            <DialogPrimitive.Close className="-my-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-sm text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none wide:size-10">
              <XIcon aria-hidden className="size-icon-sm" />
              <span className="sr-only">{t('close')}</span>
            </DialogPrimitive.Close>
          </header>

          <div
            data-slot="sheet-body"
            className={cn('min-h-0 flex-1 overflow-y-auto', !bottom && 'p-5')}
          >
            {children}
          </div>

          {footer ? (
            <footer
              className={cn(
                'flex shrink-0 justify-end gap-3',
                !bottom && 'border-t border-border p-5',
              )}
            >
              {footer}
            </footer>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
