import { CATALOG_STORAGE_KEY, useCatalogStore } from './catalog-store'
import type { HydratablePersist } from './hydration'
import { LEDGER_STORAGE_KEY, useLedgerStore } from './ledger-store'
import { PLANNING_STORAGE_KEY, usePlanningStore } from './planning-store'

/**
 * The IndexedDB-backed stores, by the key each persists under: the list the
 * root route waits on, and the one the error screen retries. One list, so the
 * two can never disagree about which stores exist.
 */
export const HYDRATED_STORES: Record<string, HydratablePersist> = {
  [LEDGER_STORAGE_KEY]: useLedgerStore.persist,
  [CATALOG_STORAGE_KEY]: useCatalogStore.persist,
  [PLANNING_STORAGE_KEY]: usePlanningStore.persist,
}
