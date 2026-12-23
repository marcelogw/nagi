import { useRef } from 'react'

/**
 * Gives the focus back to whatever opened a dialog. Radix only returns it to
 * its own `Trigger`, and a dialog here is usually opened by something that is
 * not one: a row action, a button in a toolbar. Without this, closing it drops
 * focus on <body> and the keyboard user starts over.
 *
 * `fallback` answers for an opener the dialog itself removed, like the row a
 * confirmed deletion takes away. Left out, focus stays where it is.
 */
export function useFocusReturn(fallback?: () => HTMLElement | null) {
  const opener = useRef<HTMLElement | null>(null)

  return {
    /** For `onOpenAutoFocus`, before anything in the dialog takes the focus. */
    remember() {
      const active = document.activeElement
      // Opened by a link, nothing had focus: the body is no opener.
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null
    },
    /** For `onCloseAutoFocus`. A caller that prevented the event places the focus itself. */
    giveBack(event: Event) {
      if (event.defaultPrevented) return
      event.preventDefault()
      // The exit animation has played by now, and the reader may have moved on
      // to something else. Lost focus sits on what is left around the opener.
      const active = document.activeElement
      if (active && active !== document.body && !active.contains(opener.current)) return
      if (opener.current?.isConnected) opener.current.focus()
      // The fallback may be far from where the reader was: the page stays put.
      else fallback?.()?.focus({ preventScroll: true })
    },
  }
}
