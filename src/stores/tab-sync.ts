import { onWriteElsewhere } from '@/persistence/other-tabs'
import { HYDRATED_STORES } from './hydrated-stores'
import { waitForHydration } from './hydration'
import { SETTINGS_STORAGE_KEY, useSettingsStore } from './settings-store'

/**
 * Keeps this tab on what the other tabs write: a store another tab wrote is
 * read again here, so the next edit in this one lands on top of it instead of
 * putting an older copy back. Called once, as the app starts.
 *
 * A store that cannot be read again reloads the page. What is on screen is
 * stale by then and must not be written, and the usual cause is a newer version
 * of the app in the other tab, which a reload brings here too. If the read
 * still fails, the error screen takes over as it does on any start.
 */
export function syncWithOtherTabs(reload: () => void = () => window.location.reload()) {
  const stopStores = onWriteElsewhere((keys) => {
    for (const key of keys) {
      const persist = HYDRATED_STORES[key]
      if (!persist) continue
      void persist.rehydrate()
      waitForHydration(key, persist).catch(reload)
    }
  })

  // The settings live in localStorage, where the browser itself tells the others.
  const onStorage = (event: StorageEvent) => {
    if (event.key === SETTINGS_STORAGE_KEY) void useSettingsStore.persist.rehydrate()
  }
  window.addEventListener('storage', onStorage)

  return () => {
    stopStores()
    window.removeEventListener('storage', onStorage)
  }
}
