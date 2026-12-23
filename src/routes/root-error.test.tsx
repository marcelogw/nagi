import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderRoute, screen, waitFor } from '@/test/render'
import { messagesFor } from '@/test/messages'
import { indexedDbAdapter } from '@/persistence/db'
import { CATALOG_STORAGE_KEY, useCatalogStore } from '@/stores/catalog-store'

// A failed read used to leave every route blank: Zustand reports the error only
// to `onRehydrateStorage` and never fires `onFinishHydration`, so the root
// route's gate waited forever.

const STORAGE_FAILURE = 'The database connection is closing.'

describe('a store that cannot load', () => {
  let consoleError: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const getItem = indexedDbAdapter.getItem.bind(indexedDbAdapter)
    vi.spyOn(indexedDbAdapter, 'getItem').mockImplementation((name) =>
      name === CATALOG_STORAGE_KEY
        ? Promise.reject(new DOMException(STORAGE_FAILURE, 'InvalidStateError'))
        : getItem(name),
    )
    await useCatalogStore.persist.rehydrate()
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await useCatalogStore.persist.rehydrate()
  })

  it.each(['en', 'pt-BR'] as const)(
    'replaces every screen with the error screen, in %s',
    async (locale) => {
      await renderRoute('/cards', { locale })
      const copy = messagesFor(locale).hydrationError

      expect(await screen.findByTestId('hydration-error')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(copy.title)
      expect(screen.getByRole('button', { name: copy.retry })).toBeInTheDocument()
      // No shell, so no screen that could write the empty defaults over what is stored.
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument()
      expect(screen.queryByTestId('cards-screen')).not.toBeInTheDocument()
    },
  )

  it('keeps the technical detail behind a disclosure', async () => {
    await renderRoute('/dashboard')

    const detail = await screen.findByTestId('hydration-error-detail')
    expect(detail.closest('details')).not.toHaveAttribute('open')
    expect(detail).toHaveTextContent(CATALOG_STORAGE_KEY)
    expect(detail).toHaveTextContent(STORAGE_FAILURE)
  })

  it('logs the error instead of swallowing it', async () => {
    await renderRoute('/dashboard')
    await screen.findByTestId('hydration-error')

    expect(consoleError).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'HydrationError', store: CATALOG_STORAGE_KEY }),
      expect.objectContaining({ message: STORAGE_FAILURE }),
    )
  })

  it('loads the app once a retry succeeds', async () => {
    const { user } = await renderRoute('/cards')
    await screen.findByTestId('hydration-error')

    vi.mocked(indexedDbAdapter.getItem).mockRestore()
    await user.click(screen.getByTestId('hydration-error-retry'))

    await waitFor(() => expect(screen.getByTestId('cards-screen')).toBeInTheDocument())
    expect(screen.queryByTestId('hydration-error')).not.toBeInTheDocument()
  })

  it('stays on the error screen when a retry fails again', async () => {
    const { user } = await renderRoute('/cards')
    await screen.findByTestId('hydration-error')

    const catalogueReads = () =>
      vi
        .mocked(indexedDbAdapter.getItem)
        .mock.calls.filter(([name]) => name === CATALOG_STORAGE_KEY).length
    const readsBefore = catalogueReads()

    await user.click(screen.getByTestId('hydration-error-retry'))

    // The retry did read storage again, and failed again.
    await waitFor(() => expect(catalogueReads()).toBe(readsBefore + 1))
    expect(await screen.findByTestId('hydration-error')).toBeInTheDocument()
    expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument()
  })
})
