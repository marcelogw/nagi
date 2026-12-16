import { HardDrive, RotateCw } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { EmptyState } from '@/components/states/EmptyState'
import { Button } from '@/components/ui/button'
import type { HydrationError } from '@/stores/hydration'

export type HydrationErrorScreenProps = {
  error: HydrationError
  onRetry: () => void
}

/**
 * What the app shows instead of every screen when stored data cannot be read
 * or migrated.
 *
 * Built from the EmptyState spec rather than drawn as a screen of its own: the
 * design has no error screen, and this is the least it can say — what
 * happened, that nothing was changed, and one way forward. Neutral, not coral
 * (coral is never alarm) and not red (nothing the user did is wrong).
 *
 * It offers no way to clear the data. The stored data is untouched — a failed
 * load writes nothing — and wiping it is a decision this screen has no design
 * for. Export is not offered either: the in-memory state after a failed load
 * is the empty default, so an export from here would be an empty backup.
 */
export function HydrationErrorScreen({ error, onRetry }: HydrationErrorScreenProps) {
  const t = useTranslations('hydrationError')

  return (
    <main
      className="flex min-h-svh items-center justify-center bg-background p-4 font-sans text-foreground"
      data-testid="hydration-error"
    >
      <EmptyState
        headingLevel="h1"
        icon={<HardDrive aria-hidden className="size-icon-xl" />}
        title={t('title')}
        message={t('message')}
        action={
          <Button type="button" onClick={onRetry} data-testid="hydration-error-retry">
            <RotateCw aria-hidden className="size-icon-sm" />
            {t('retry')}
          </Button>
        }
      >
        <details className="w-full text-left text-caption text-foreground-muted">
          <summary className="cursor-pointer text-center">{t('details')}</summary>
          <pre
            className="mt-2 overflow-x-auto rounded-md bg-surface-muted p-3 whitespace-pre-wrap"
            data-testid="hydration-error-detail"
          >
            {describe(error)}
          </pre>
        </details>
      </EmptyState>
    </main>
  )
}

function describe(error: HydrationError): string {
  const { cause } = error
  const origin = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)
  return `${error.name} (${error.store})\n${origin}`
}
