import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderRoute, screen } from '@/test/render'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'

// A screen that renders before its stores have read IndexedDB judges a mutation
// against empty data: a retype passes for a category that is in use, and a
// delete reassigns nothing.

const stores = [
  ['ledger', useLedgerStore.persist],
  ['catalog', useCatalogStore.persist],
  ['planning', usePlanningStore.persist],
] as const

afterEach(() => vi.restoreAllMocks())

describe('a cold load', () => {
  it.each(stores)('renders no screen until the %s store has hydrated', async (_, persist) => {
    let finish: (() => void) | undefined
    vi.spyOn(persist, 'hasHydrated').mockReturnValue(false)
    vi.spyOn(persist, 'onFinishHydration').mockImplementation((listener: unknown) => {
      finish = () => (listener as () => void)()
      return () => {}
    })

    const landing = renderRoute('/categories')

    await vi.waitFor(() => expect(finish).toBeDefined())
    expect(screen.queryByRole('button', { name: 'New category' })).toBeNull()

    finish!()
    await landing

    expect(await screen.findByRole('button', { name: 'New category' })).toBeDefined()
  })
})
