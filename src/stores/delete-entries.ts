import { deleteYear, noEntries, type EntryRecords } from '@/domain/clearing'
import { newId } from '@/domain/ids'
import { onDevice, replaceAll } from './device-data'

/** What the danger zone deletes: one year's entries, or every entry. */
export type DeletionScope = number | 'all'

/**
 * Deletes every entry in `scope`, for good. False, with nothing changed, if the
 * result could not be stored. The other tabs read the stores again, as they do
 * after any write.
 */
export async function deleteEntries(scope: DeletionScope): Promise<boolean> {
  const { ledger, catalog, planning } = onDevice()
  const records: EntryRecords = {
    incomes: ledger.incomes,
    expenses: ledger.expenses,
    savingsEntries: ledger.savingsEntries,
    recurrences: ledger.recurrences,
    installments: planning.installments,
  }
  const { installments, ...entries } =
    scope === 'all' ? noEntries() : deleteYear(records, scope, newId)
  return replaceAll({
    ledger: { ...ledger, ...entries },
    catalog,
    planning: { ...planning, installments },
  })
}
