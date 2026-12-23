import { isoDateOf, timestampToDate } from '@/domain/date'
import { downloadText } from '@/lib/download'
import { buildSnapshot, toJson, type Snapshot } from '@/persistence/export'
import { checkSnapshot, readSnapshot, type ImportFailure } from '@/persistence/import'
import { useCatalogStore } from './catalog-store'
import { isUnchanged, onDevice, replaceAll, split } from './device-data'
import { useLedgerStore } from './ledger-store'
import { usePlanningStore } from './planning-store'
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
