import { useEffect } from 'react'
import { ErrorComponent, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { HydrationErrorScreen } from '@/components/errors/HydrationErrorScreen'
import { useAppUpdateStore } from '@/stores/app-update-store'
import { HydrationError, retryFailedHydrations } from '@/stores/hydration'
import { HYDRATED_STORES } from '@/stores/hydrated-stores'

/**
 * The root route's error boundary. Only a failed hydration has a screen;
 * anything else falls through to the router's own, rather than being
 * mislabelled as a storage problem.
 */
export function RootErrorRoute({ error }: ErrorComponentProps) {
  const router = useRouter()

  // There is no shell here to offer a new version, and nothing half-typed to
  // lose in this tab. The version may be the one that repairs this, so it goes straight in.
  const offers = useAppUpdateStore((state) => state.offers)
  useEffect(() => {
    if (offers > 0) useAppUpdateStore.getState().apply()
  }, [offers])

  if (!(error instanceof HydrationError)) return <ErrorComponent error={error} />

  function retry() {
    retryFailedHydrations(HYDRATED_STORES)
    // Re-runs the root `beforeLoad`, which waits on the stores again and
    // clears this boundary once they load.
    void router.invalidate()
  }

  return <HydrationErrorScreen error={error} onRetry={retry} />
}
