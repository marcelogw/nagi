import { now as timestamp, type Timestamp } from '@/domain/date'
import type { DomainState } from '@/domain/invariants'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { PlanningData } from '@/stores/planning-store'

/**
 * The shape version of an exported snapshot, bumped whenever a field is added,
 * removed or made required — v2 carries `Category.type`, the three system
 * categories, a required category on every entry, and the horizon; v3 a day on
 * every recurrence template, and no `Expense.kind`; v4 a category and a day on
 * every installment plan; v5 the bill totals typed per card and month.
 *
 * `parseSnapshot` rejects anything else outright. It used to be a literal `1`
 * nobody read back, so a v1 backup passed shape validation and only fell over
 * at the invariants, reporting a dozen violations for one root cause.
 */
export const SNAPSHOT_VERSION = 5

export type Snapshot = {
  version: number
  exportedAt: Timestamp
} & DomainState

export function buildSnapshot(params: {
  ledger: LedgerData
  catalog: CatalogData
  planning: PlanningData
  now: () => number
}): Snapshot {
  return {
    version: SNAPSHOT_VERSION,
    exportedAt: timestamp(() => new Date(params.now())),
    categories: params.catalog.categories,
    creditCards: params.catalog.creditCards,
    incomes: params.ledger.incomes,
    expenses: params.ledger.expenses,
    savingsEntries: params.ledger.savingsEntries,
    recurrences: params.ledger.recurrences,
    cardBills: params.ledger.cardBills,
    horizon: params.ledger.horizon,
    installments: params.planning.installments,
    goals: params.planning.goals,
  }
}

export function toJson(snapshot: Snapshot): string {
  return JSON.stringify(snapshot, null, 2)
}
