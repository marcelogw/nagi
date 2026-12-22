import { isoDateOf, timestampToDate } from '@/domain/date'
import { downloadText } from '@/lib/download'
import { buildSnapshot, toJson, type Snapshot } from '@/persistence/export'
import { commitSnapshot, type ImportFailure } from '@/persistence/import'
import { useCatalogStore, type CatalogData } from './catalog-store'
import { useLedgerStore, type LedgerData } from './ledger-store'
import { usePlanningStore, type PlanningData } from './planning-store'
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

/** Saves what is on this device as a file, notes when, and returns the file's name. */
export function exportBackup(): string {
  const snapshot = currentSnapshot()
  const at = snapshot.exportedAt
  // The local day, not the timestamp's: at night in São Paulo, UTC is already tomorrow.
  const name = `nagi-${isoDateOf(timestampToDate(at))}.json`
  downloadText(name, toJson(snapshot), 'application/json')
  useSettingsStore.getState().setLastExportedAt(at)
  return name
}

/**
 * Replaces everything on this device with `snapshot`, or changes nothing if it
 * breaks an invariant. `undo` puts back exactly what was here before.
 */
export function importBackup(snapshot: Snapshot): { ok: true; undo: () => void } | ImportFailure {
  const { incomes, expenses, savingsEntries, recurrences, horizon } = useLedgerStore.getState()
  const { categories, creditCards } = useCatalogStore.getState()
  const { installments, goals } = usePlanningStore.getState()
  const ledger: LedgerData = { incomes, expenses, savingsEntries, recurrences, horizon }
  const catalog: CatalogData = { categories, creditCards }
  const planning: PlanningData = { installments, goals }

  const result = commitSnapshot(snapshot, {
    setLedger: useLedgerStore.setState,
    setCatalog: useCatalogStore.setState,
    setPlanning: usePlanningStore.setState,
  })
  if (!result.ok) return result

  return {
    ok: true,
    undo: () => {
      useCatalogStore.setState(catalog)
      useLedgerStore.setState(ledger)
      usePlanningStore.setState(planning)
    },
  }
}
