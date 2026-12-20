import { createContext, useContext } from 'react'

/**
 * The place in the shell's narrow header a screen can put its own control —
 * `responsivo.card.html` draws the monthly view's "‹ July ›" there, between
 * the brand and the profile. `null` until the header mounts, and outside the
 * shell altogether; a screen portals into it when it is there and draws
 * nothing in it otherwise.
 */
export const HeaderSlotContext = createContext<HTMLElement | null>(null)

export function useHeaderSlot(): HTMLElement | null {
  return useContext(HeaderSlotContext)
}
