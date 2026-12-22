import { isoDateOf, timestampToDate } from '@/domain/date'
import { downloadText } from '@/lib/download'
import { buildSnapshot, toJson, type Snapshot } from '@/persistence/export'
import { indexedDbAdapter } from '@/persistence/db'
import { checkSnapshot, readSnapshot, type ImportFailure } from '@/persistence/import'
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
import { useSettingsStore } from './settings-store'

/** Everything the three stores hold right now, as a backup would carry it. */
export function currentSnapshot(): Snapshot {
  return buildSnapshot({
    ledger: useLedgerStore.getState(),
    catalog: useCatalogStore.getState(),
    planning: usePlanningStore.getState(),
    now: Date.now,
  })
}

export type ExportedBackup = {
  fileName: string
  /** Whether the file would import again. Written either way: a flawed copy beats none. */
  restorable: boolean
}

/** Saves what is on this device as a file, and notes when if it can be restored. */
export function exportBackup(): ExportedBackup {
  const snapshot = currentSnapshot()
  const at = snapshot.exportedAt
  // The local day, not the timestamp's: at night in São Paulo, UTC is already tomorrow.
  const fileName = `nagi-${isoDateOf(timestampToDate(at))}.json`
  downloadText(fileName, toJson(snapshot), 'application/json')
  const restorable = readSnapshot(toJson(snapshot)).ok
  if (restorable) useSettingsStore.getState().setLastExportedAt(at)
  return { fileName, restorable }
}

type DeviceData = { ledger: LedgerData; catalog: CatalogData; planning: PlanningData }

function split(state: LedgerData & CatalogData & PlanningData): DeviceData {
  const { incomes, expenses, savingsEntries, recurrences, horizon } = state
  const { categories, creditCards, installments, goals } = state
  return {
    ledger: { incomes, expenses, savingsEntries, recurrences, horizon },
    catalog: { categories, creditCards },
    planning: { installments, goals },
  }
}

const onDevice = () =>
  split({
    ...useLedgerStore.getState(),
    ...useCatalogStore.getState(),
    ...usePlanningStore.getState(),
  })

/** Whether the stores still hold exactly these objects — any edit replaces one. */
function isUnchanged(data: DeviceData): boolean {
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
async function replaceAll({ ledger, catalog, planning }: DeviceData): Promise<boolean> {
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

/**
 * Replaces everything on this device with `snapshot`, or changes nothing.
 *
 * `undo` puts back exactly what was here before, and resolves false without
 * touching anything if the data has changed since: it would take that change
 * with it.
 */
export async function importBackup(
  snapshot: Snapshot,
): Promise<{ ok: true; undo: () => Promise<boolean> } | ImportFailure> {
  const checked = checkSnapshot(snapshot)
  if (!checked.ok) return checked

  const before = onDevice()
  const imported = split(snapshot)
  if (!(await replaceAll(imported))) {
    return { ok: false, reason: 'not-saved', errors: ['The data could not be stored'] }
  }
  return {
    ok: true,
    undo: async () => isUnchanged(imported) && (await replaceAll(before)),
  }
}
