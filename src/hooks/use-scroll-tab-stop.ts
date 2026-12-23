import { useCallback } from 'react'

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

/**
 * A ref for a scroller inside a dialog. Text that is only read has nothing to
 * tab to, and the dialog's focus trap never lets a keyboard reach the scroller
 * itself, so what is below the fold could not be read without a pointer.
 *
 * A tab stop only while there is something to scroll to and no control inside
 * that would scroll it into view anyway — a form gets no extra stop.
 */
export function useScrollTabStop() {
  return useCallback((scroller: HTMLElement | null) => {
    if (!scroller) return
    const sync = () => {
      const overflows = scroller.scrollHeight > scroller.clientHeight
      if (overflows && !scroller.querySelector(FOCUSABLE)) scroller.tabIndex = 0
      else scroller.removeAttribute('tabindex')
    }
    sync()
    const observer = new ResizeObserver(sync)
    for (const element of [scroller, ...scroller.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [])
}
