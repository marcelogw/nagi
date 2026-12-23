import { useCallback } from 'react'

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

/**
 * A ref for a scroller inside a dialog. Text that is only read has nothing to
 * tab to, and the dialog's focus trap never lets a keyboard reach the scroller
 * itself, so what is below the fold could not be read without a pointer.
 *
 * A tab stop only while there is something to scroll to and no control inside
 * that would scroll it into view anyway — a form gets no extra stop. While it
 * is one, it is a group named by the dialog's title, so a screen reader that
 * lands on it has something to say.
 */
export function useScrollTabStop() {
  return useCallback((scroller: HTMLElement | null) => {
    if (!scroller) return
    const sync = () => {
      const overflows = scroller.scrollHeight > scroller.clientHeight
      if (!overflows || scroller.querySelector(FOCUSABLE)) {
        for (const name of ['tabindex', 'role', 'aria-labelledby']) scroller.removeAttribute(name)
        return
      }
      scroller.tabIndex = 0
      scroller.setAttribute('role', 'group')
      // The dialog learns its title's id only after this ref runs, so the
      // observer's first call is the one that finds it.
      const title = scroller.parentElement
        ?.closest('[aria-labelledby]')
        ?.getAttribute('aria-labelledby')
      if (title) scroller.setAttribute('aria-labelledby', title)
    }
    sync()
    const observer = new ResizeObserver(sync)
    for (const element of [scroller, ...scroller.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [])
}
