import type { ComponentProps, ReactNode } from 'react'
import { XIcon, type LucideIcon } from 'lucide-react'
import { AlertDialog as AlertDialogPrimitive } from 'radix-ui'
import { Button } from '@/components/ui/button'
import { useScrollTabStop } from '@/hooks/use-scroll-tab-stop'
import { cn } from '@/lib/utils'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from './AlertDialog'

/** The icon tile's colour: red for a deletion, the primary tint for a change. */
export type ConfirmTone = 'danger' | 'primary'

type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  icon: LucideIcon
  tone: ConfirmTone
  title: string
  message: string
  /**
   * Where the way out sits. `footer` is a Cancelar button beside the answer —
   * `overlays.card.html`'s "Excluir lançamento?". `corner` is the ✕ beside the
   * title, which the scope question uses so both its answers fit as buttons
   * (the card 147 canvas, "Escopo").
   */
  cancel: { placement: 'footer' | 'corner'; label: string }
  /** Something to fill in before answering, under the message. */
  body?: ReactNode
  /** The answers, as `AlertDialogAction`s. They close the dialog when clicked. */
  children: ReactNode
  /** Where focus goes when the answer removed what opened the dialog. */
  fallbackFocus?: (() => HTMLElement | null) | undefined
  'data-testid'?: string
}

const TILE: Record<ConfirmTone, string> = {
  danger: 'bg-danger-tint text-danger-text',
  primary: 'bg-primary-tint text-primary-text',
}

/**
 * The design's `ConfirmDialog`: a tinted icon tile, a plain-language question,
 * and its answers. Built on the glass `AlertDialogContent`, so it is answered
 * rather than dismissed by a click outside, and Escape still closes it.
 *
 * Two widths, both drawn: 352px with a Cancelar button, 408px when the way out
 * is the corner ✕ and the footer holds two answers. The title is `text-body`
 * — a confirm dialog's title is the base size (design skill §7).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  icon: Icon,
  tone,
  title,
  message,
  cancel,
  body,
  children,
  fallbackFocus,
  'data-testid': testId,
}: ConfirmDialogProps) {
  const corner = cancel.placement === 'corner'
  const scrollTabStop = useScrollTabStop()

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        data-testid={testId}
        fallbackFocus={fallbackFocus}
        className={cn(
          'rounded-xl p-5',
          corner ? 'max-w-(--confirm-width-wide)' : 'max-w-(--confirm-width)',
        )}
      >
        {/* Outside what scrolls, which needs a tab stop of its own when nothing in it
            takes the focus, and before it: the ✕ is focused first, and Tab goes on in
            reading order. 44px below the breakpoint, 40px above: the touch-target floor. */}
        {corner ? (
          <AlertDialogPrimitive.Cancel className="absolute top-3 right-3 flex size-touch shrink-0 items-center justify-center rounded-md text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none wide:size-10">
            <XIcon aria-hidden className="size-icon-sm" />
            <span className="sr-only">{cancel.label}</span>
          </AlertDialogPrimitive.Cancel>
        ) : null}
        {/* What scrolls on a small phone. The ✕ hangs from the panel and the answers
            come after, so both stay put. The inset keeps a focus ring whole. */}
        <div
          ref={scrollTabStop}
          className="-m-1 flex min-h-0 flex-col gap-4 overflow-y-auto rounded-sm p-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          data-testid="confirm-scroll"
        >
          <div className="flex gap-4">
            <span
              aria-hidden
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-md',
                TILE[tone],
              )}
            >
              <Icon className="size-icon-lg" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <AlertDialogTitle className="font-heading text-body font-bold text-foreground">
                {title}
              </AlertDialogTitle>
              <AlertDialogDescription className="text-body text-pretty text-foreground-muted">
                {message}
              </AlertDialogDescription>
            </div>
            {corner ? (
              // The room the ✕ takes, so no text runs under it.
              <span aria-hidden className="w-9 shrink-0 wide:w-8" />
            ) : null}
          </div>

          {body}
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-3">
          {corner ? null : (
            <AlertDialogPrimitive.Cancel asChild>
              <Button variant="outline" size="lg">
                {cancel.label}
              </Button>
            </AlertDialogPrimitive.Cancel>
          )}
          {children}
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** An answer that closes the dialog: the app's `Button`, as every shipped dialog uses it. */
export function ConfirmAction({ size = 'lg', ...props }: ComponentProps<typeof Button>) {
  return (
    <AlertDialogPrimitive.Action asChild>
      <Button size={size} {...props} />
    </AlertDialogPrimitive.Action>
  )
}
