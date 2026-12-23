import { useEffect, useRef } from 'react'
import { RefreshCw } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { registerSW } from 'virtual:pwa-register'
import { useToastStore } from '@/stores/toast-store'

/** How long an open app goes without asking whether there is a new version. */
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Installs the service worker, and says when a new version is ready.
 *
 * The new version waits: the toast's action reloads into it, and leaving the
 * toast alone is a fine answer — it is offered again on the next load, and
 * takes over by itself once every Nagi tab has been closed.
 *
 * A browser looks for a new version when a page loads. An installed app can
 * stay open for weeks without loading one, so coming back to it asks too.
 *
 * Mounted once, at the shell. The dev server has no service worker, and there
 * this does nothing.
 */
export function useAppUpdate(): void {
  const t = useTranslations('appUpdate')
  const show = useToastStore((state) => state.show)

  // Read when the version arrives, which can be long after a language change.
  const announce = useRef(() => {})
  announce.current = () => {
    show({
      message: t('ready'),
      icon: RefreshCw,
      action: { label: t('reload'), run: () => void reload.current() },
    })
  }
  const reload = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let registration: ServiceWorkerRegistration | undefined
    let lastCheck = Date.now()

    reload.current = registerSW({
      onNeedRefresh: () => announce.current(),
      onRegisteredSW: (_url, registered) => {
        registration = registered
      },
    })

    const check = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return
      lastCheck = Date.now()
      // Offline is the ordinary reason to fail, and the next return asks again.
      registration?.update().catch(() => {})
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
}
