import { deleteYear, noEntries, type EntryRecords } from '@/domain/clearing'
import { newId } from '@/domain/ids'
import { indexedDbAdapter } from '@/persistence/db'
import { onDevice, replaceAll } from './device-data'
import { LEDGER_STORAGE_KEY } from './ledger-store'
import { PLANNING_STORAGE_KEY } from './planning-store'

/** What the danger zone deletes: one year's entries, or every entry. */
export type DeletionScope = number | 'all'

/**
 * Deletes every entry in `scope`, for good. False, with nothing changed, if the
 * result could not be stored. The copies a data migration left on the device
 * hold the same entries, so they go too. The other tabs read the stores again, as they do
 * after any write.
 */
export async function deleteEntries(scope: DeletionScope): Promise<boolean> {
  const { ledger, catalog, planning } = onDevice()
  const records: EntryRecords = {
    incomes: ledger.incomes,
    expenses: ledger.expenses,
    savingsEntries: ledger.savingsEntries,
    recurrences: ledger.recurrences,
    cardBills: ledger.cardBills,
    installments: planning.installments,
  }
  const { installments, ...entries } =
    scope === 'all' ? noEntries() : deleteYear(records, scope, newId)
  const stored = await replaceAll({
    ledger: { ...ledger, ...entries },
    catalog,
    planning: { ...planning, installments },
  })
  if (stored) {
    await Promise.all(
      [LEDGER_STORAGE_KEY, PLANNING_STORAGE_KEY].map((key) =>
        indexedDbAdapter.pruneBackups(key, 0),
      ),
    ).catch((error: unknown) => console.error('Could not delete the migration copies', error))
  }
  return stored
}
