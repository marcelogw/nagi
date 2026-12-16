import { ErrorComponent, useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { HydrationErrorScreen } from '@/components/errors/HydrationErrorScreen'
import { HydrationError, retryFailedHydrations } from '@/stores/hydration'
import { HYDRATED_STORES } from '@/stores/hydrated-stores'

/**
 * The root route's error boundary. Only a failed hydration has a screen;
 * anything else falls through to the router's own, rather than being
 * mislabelled as a storage problem.
 */
export function RootErrorRoute({ error }: ErrorComponentProps) {
  const router = useRouter()

  if (!(error instanceof HydrationError)) return <ErrorComponent error={error} />

  function retry() {
    retryFailedHydrations(HYDRATED_STORES)
    // Re-runs the root `beforeLoad`, which waits on the stores again and
    // clears this boundary once they load.
    void router.invalidate()
  }

  return <HydrationErrorScreen error={error} onRetry={retry} />
}
