import type { LucideIcon } from 'lucide-react'
import { create } from 'zustand'
import { newId, type Uuid } from '@/domain/ids'

/**
 * How long a toast stays before it leaves on its own. Generous on purpose:
 * the Toast artefact asks for "a generous undo window", and an undo that
 * expires while the reader is still finding the button is no undo.
 */
export const TOAST_DURATION_MS = 8000

export type Toast = {
  id: Uuid
  /** Already translated. */
  message: string
  description?: string
  icon: LucideIcon
  /** Desfazer: its label and what it puts back. The toast closes after it runs. */
  action?: { label: string; run: () => void }
}

type ToastState = {
  toasts: Toast[]
  /** Shows a toast and returns its id. */
  show: (toast: Omit<Toast, 'id'>) => Uuid
  dismiss: (id: Uuid) => void
}

/**
 * The toasts on screen. Not persisted: a toast is about the last few seconds,
 * and an undo offered again after a reload would undo something the reader
 * has long stopped looking at. `<Toaster />`, mounted once in the shell,
 * renders whatever is here.
 */
export const useToastStore = create<ToastState>()((set) => ({
  toasts: [],
  show: (toast) => {
    const id = newId()
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }))
    return id
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))
