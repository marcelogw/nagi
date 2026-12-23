import { indexedDbAdapter } from '@/persistence/db'
import {
  CATALOG_STORAGE_KEY,
  CATALOG_STORE_VERSION,
  useCatalogStore,
  type CatalogData,
} from './catalog-store'
import {
  LEDGER_STORAGE_KEY,
  LEDGER_STORE_VERSION,
  useLedgerStore,
  type LedgerData,
} from './ledger-store'
import {
  PLANNING_STORAGE_KEY,
  PLANNING_STORE_VERSION,
  usePlanningStore,
  type PlanningData,
} from './planning-store'

export type DeviceData = { ledger: LedgerData; catalog: CatalogData; planning: PlanningData }

/** The stores' data, without their actions, one part per store. */
export function split(state: LedgerData & CatalogData & PlanningData): DeviceData {
  const { incomes, expenses, savingsEntries, recurrences, cardBills, horizon } = state
  const { categories, creditCards, installments, goals } = state
  return {
    ledger: { incomes, expenses, savingsEntries, recurrences, cardBills, horizon },
    catalog: { categories, creditCards },
    planning: { installments, goals },
  }
}

/** What the three stores hold right now. */
export const onDevice = () =>
  split({
    ...useLedgerStore.getState(),
    ...useCatalogStore.getState(),
    ...usePlanningStore.getState(),
  })

/** Whether the stores still hold exactly these objects — any edit replaces one. */
export function isUnchanged(data: DeviceData): boolean {
  const current = onDevice()
  const same = <T extends object>(a: T, b: T) =>
    Object.entries(a).every(([key, value]) => value === b[key as keyof T])
  return (
    same(data.ledger, current.ledger) &&
    same(data.catalog, current.catalog) &&
    same(data.planning, current.planning)
  )
}

/**
 * Puts `data` in the three stores, once it is safely stored: one transaction
 * first, in the shape `persist` writes, so a failure leaves both the disk and
 * the screen on what was there. False if it could not be stored.
 */
export async function replaceAll({ ledger, catalog, planning }: DeviceData): Promise<boolean> {
  const stored = (state: object, version: number) => JSON.stringify({ state, version })
  try {
    await indexedDbAdapter.setItems([
      [LEDGER_STORAGE_KEY, stored(ledger, LEDGER_STORE_VERSION)],
      [CATALOG_STORAGE_KEY, stored(catalog, CATALOG_STORE_VERSION)],
      [PLANNING_STORAGE_KEY, stored(planning, PLANNING_STORE_VERSION)],
    ])
  } catch (error) {
    console.error('Could not store the data', error)
    return false
  }
  useCatalogStore.setState(catalog)
  useLedgerStore.setState(ledger)
  usePlanningStore.setState(planning)
  return true
}
