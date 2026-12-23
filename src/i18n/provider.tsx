import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { IntlProvider } from 'use-intl'
import { useSettingsStore } from '@/stores/settings-store'
import { APP_TIME_ZONE, loadedMessages, loadMessages, type Locale } from './locales'

export function AppIntlProvider({ children }: { children: ReactNode }) {
  // The store is the single source of truth for the locale, so a switch is an
  // ordinary state update: React re-renders the tree in place, and nothing
  // reloads the page or re-reads the locale from anywhere else.
  const chosen = useSettingsStore((state) => state.locale)

  // A language whose catalogue is still on its way is not shown yet: the tree
  // stays whole in the last one that arrived, and nothing is drawn before the
  // first. Text, number formats and `lang` all follow `locale`, so they change
  // together.
  const [arrived, setArrived] = useState<Locale | null>(null)
  const locale = loadedMessages(chosen) ? chosen : arrived
  const messages = locale ? loadedMessages(locale) : undefined

  useEffect(() => {
    let current = true
    loadMessages(chosen).then(
      () => {
        if (current) setArrived(chosen)
      },
      // The browser already logs the failed download. The language on screen
      // stays; with none yet, the page is as blank as when the app's own script
      // fails to arrive, and a reload is the way out of both.
      () => {},
    )
    return () => {
      current = false
    }
  }, [chosen])

  // `index.html` can only name one language, and it is what a screen reader
  // picks its pronunciation from. Before paint, so no frame is in one language
  // and marked as another.
  useLayoutEffect(() => {
    if (locale) document.documentElement.lang = locale
  }, [locale])

  if (!locale || !messages) return null

  return (
    <IntlProvider locale={locale} messages={messages} timeZone={APP_TIME_ZONE}>
      {children}
    </IntlProvider>
  )
}
