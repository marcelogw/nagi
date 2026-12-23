import { useEffect, useRef, useState } from 'react'
import { XIcon } from 'lucide-react'
import { Toast as ToastPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { TOAST_DURATION_MS, useToastStore, type Toast } from '@/stores/toast-store'

/**
 * Where toasts appear — mounted once, in the shell. Anything shows one through
 * `useToastStore().show`.
 *
 * Radix Toast brings the live region (a toast is announced without taking
 * focus), F8 to reach the region, swipe to dismiss, and the pause on hover and
 * focus — so the undo window never closes under a pointer or a keyboard
 * that is already on its way to the button.
 *
 * Bottom and centred, stacking upwards (the Toast artefact: "stack multiples
 * bottom-up"); below the breakpoint it sits clear of the fixed TabBar. Where
 * exactly a toast sits on screen is not drawn — see the entry form's card.
 */
export function Toaster() {
  const t = useTranslations('toast')
  const toasts = useToastStore((state) => state.toasts)

  return (
    <ToastPrimitive.Provider duration={TOAST_DURATION_MS} label={t('label')}>
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
      <ToastPrimitive.Viewport
        label={t('region', { hotkey: '{hotkey}' })}
        className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-(--toast-max-width) flex-col gap-2 outline-none wide:bottom-6"
      />
    </ToastPrimitive.Provider>
  )
}

/** Removes the toast from the store once Radix has played its exit and unmounted it. */
function UnmountSignal({ onUnmount }: { onUnmount: () => void }) {
  const latest = useRef(onUnmount)
  latest.current = onUnmount
  useEffect(() => () => latest.current(), [])
  return null
}

type ToastItemProps = { toast: Toast }

/**
 * One toast as `overlays.card.html` draws it: a muted icon, the message and
 * an optional line under it, the action as a primary text button, and a
 * dismiss ✕. On `glass-panel` — the light floating surface the artefact draws
 * — rather than the inverted `glass-toast`; see the entry form's card.
 */
function ToastItem({ toast }: ToastItemProps) {
  const t = useTranslations('toast')
  const dismiss = useToastStore((state) => state.dismiss)
  const [open, setOpen] = useState(true)
  const closed = useRef(false)
  const Icon = toast.icon

  return (
    <ToastPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        closed.current = !next
        setOpen(next)
      }}
      data-testid="toast"
      className="flex items-center gap-3 rounded-md border py-3 pr-3 pl-3.5 shadow-lg glass-panel state-open:animate-toast-in state-closed:animate-toast-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
    >
      <UnmountSignal
        onUnmount={() => {
          if (closed.current) dismiss(toast.id)
        }}
      />
      <Icon aria-hidden className="size-icon-md shrink-0 text-foreground-muted" />
      <div className="flex min-w-0 flex-1 flex-col gap-px">
        <ToastPrimitive.Title className="text-body font-medium text-foreground">
          {toast.message}
        </ToastPrimitive.Title>
        {toast.description ? (
          <ToastPrimitive.Description className="text-caption text-foreground-muted">
            {toast.description}
          </ToastPrimitive.Description>
        ) : null}
      </div>
      {toast.action ? (
        <ToastPrimitive.Action
          altText={toast.action.label}
          onClick={toast.action.run}
          className="shrink-0 rounded-sm px-3 py-2 text-body font-semibold text-primary-text transition-colors duration-fast ease-settle hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        >
          {toast.action.label}
        </ToastPrimitive.Action>
      ) : null}
      <ToastPrimitive.Close className="flex size-touch shrink-0 items-center justify-center rounded-md text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none wide:size-10">
        <XIcon aria-hidden className="size-icon-sm" />
        <span className="sr-only">{t('dismiss')}</span>
      </ToastPrimitive.Close>
    </ToastPrimitive.Root>
  )
}
