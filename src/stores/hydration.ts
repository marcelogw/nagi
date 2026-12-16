/**
 * Whether each IndexedDB-backed store managed to load what was stored.
 *
 * Zustand's `persist` reports a failed read or migration to exactly one place —
 * the `onRehydrateStorage` callback — and then never fires
 * `onFinishHydration`. Anything that only waits for the finish waits forever,
 * which is how a failed migration used to leave every route blank. This module
 * turns that callback into a state the router can await and a UI can render.
 *
 * It holds no store itself, so the stores can import it without a cycle.
 */

/** A store's `persist` API, narrowed to what waiting on and retrying it needs. */
export type HydratablePersist = {
  hasHydrated: () => boolean
  onFinishHydration: (done: () => void) => () => void
  rehydrate: () => Promise<void> | void
}

/** The failure of one store's hydration, keeping the original error as `cause`. */
export class HydrationError extends Error {
  readonly store: string

  constructor(store: string, cause: unknown) {
    const detail = cause instanceof Error ? cause.message : String(cause)
    super(`Could not load the stored "${store}" data: ${detail}`, { cause })
    this.name = 'HydrationError'
    this.store = store
  }
}

const failures = new Map<string, HydrationError>()
const listeners = new Set<(store: string) => void>()

/**
 * The `onRehydrateStorage` option for the store persisted under `store`.
 *
 * The outer call runs as each hydration starts, which is what clears a failure
 * on retry; the inner one runs when it ends, with `error` set only on failure.
 */
export function trackHydration(store: string) {
  return () => {
    failures.delete(store)
    return (_state: unknown, error: unknown) => {
      if (error === undefined) return
      const failure = new HydrationError(store, error)
      // Never swallowed: the screen shows a summary, the console keeps the stack.
      console.error(failure, error)
      failures.set(store, failure)
      for (const listener of listeners) listener(store)
    }
  }
}

/** Resolves once the store has loaded, rejects with a `HydrationError` if it cannot. */
export function waitForHydration(store: string, persist: HydratablePersist): Promise<void> {
  return new Promise((resolve, reject) => {
    if (persist.hasHydrated()) return resolve()
    const failed = failures.get(store)
    if (failed) return reject(failed)

    const stopFinish = persist.onFinishHydration(() => {
      stop()
      resolve()
    })
    const onFailure = (failedStore: string) => {
      if (failedStore !== store) return
      stop()
      reject(failures.get(store))
    }
    listeners.add(onFailure)
    function stop() {
      stopFinish()
      listeners.delete(onFailure)
    }
  })
}

/**
 * Reads storage again for every store whose hydration failed.
 *
 * Only the failed ones: a store that loaded is left alone rather than having
 * its in-memory state replaced under it.
 */
export function retryFailedHydrations(stores: Record<string, HydratablePersist>): void {
  for (const [store, persist] of Object.entries(stores)) {
    if (failures.has(store)) void persist.rehydrate()
  }
}
