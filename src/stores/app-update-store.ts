import { create } from 'zustand'
import { registerSW } from 'virtual:pwa-register'

/** How long an open app goes without asking whether there is a new version. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

type AppUpdateState = {
  /** How many times a waiting version has been put forward. Zero: there is none. */
  offers: number
  /** Lets the waiting version take over, which reloads every open tab. */
  apply: () => void
}

export const useAppUpdateStore = create<AppUpdateState>()(() => ({
  offers: 0,
  apply: () => {},
}))

/**
 * Installs the service worker and watches for a new version, which waits until
 * something calls `apply`: the toast in the shell, or the error screen. Outside
 * React because the error screen replaces the shell, and a release that repairs
 * that error has to reach it.
 *
 * A browser looks for a new version when a page loads. An installed app can
 * stay open for weeks without loading one, so coming back to it asks too, and
 * puts forward again a version whose toast went unanswered.
 *
 * The dev server has no service worker, and there this does nothing.
 */
export function watchForAppUpdate(reload: () => void = () => window.location.reload()) {
  const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
  if (!worker) return () => {}

  const offer = () => useAppUpdateStore.setState(({ offers }) => ({ offers: offers + 1 }))
  let registration: ServiceWorkerRegistration | undefined
  let lastCheck = Date.now()

  // The plugin reloads by itself only in a page that a worker already served
  // when it opened, which leaves out the tab of the very first visit. That tab's
  // first worker is not a new version; whatever replaces it is.
  let served = worker.controller !== null
  // A hard reload opens the page without its worker. A tab like that does not
  // hold a new version back: it takes over with nobody asked, and the page goes
  // on with the old files until it reloads.
  let unserved = false
  let replaced = false
  let accepted = false
  const onControllerChange = () => {
    if (served || accepted) reload()
    else if (unserved) {
      replaced = true
      offer()
    }
    served = true
  }
  worker.addEventListener('controllerchange', onControllerChange)

  const update = registerSW({
    onNeedRefresh: offer,
    onNeedReload: () => {},
    onRegisteredSW: (_url, registered) => {
      registration = registered
      // Still activating is the first visit's worker, about to claim this page.
      unserved = !served && registered?.active?.state === 'activated'
    },
  })
  const apply = () => {
    // It took over already, so unless a newer one waits there is no worker to tell.
    if (replaced && !registration?.waiting) return reload()
    accepted = true
    void update()
  }
  useAppUpdateStore.setState({ apply })

  const check = () => {
    if (document.visibilityState !== 'visible') return
    const now = Date.now()
    if (now - lastCheck < UPDATE_CHECK_INTERVAL_MS) return
    const previous = lastCheck
    lastCheck = now
    if (registration?.waiting || replaced) offer()
    // Offline is the ordinary reason to fail: the next return asks again.
    else registration?.update().catch(() => (lastCheck = previous))
  }
  document.addEventListener('visibilitychange', check)

  return () => {
    worker.removeEventListener('controllerchange', onControllerChange)
    document.removeEventListener('visibilitychange', check)
  }
}
