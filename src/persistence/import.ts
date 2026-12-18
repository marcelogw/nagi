import { validate } from '@/domain/invariants'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { PlanningData } from '@/stores/planning-store'
import { SNAPSHOT_VERSION, type Snapshot } from './export'
import { migrateLedgerV2ToV3 } from './migrations'

/**
 * The one older snapshot version still read: v2 differs from v3 only in the
 * ledger, so it is upgraded through the store's own v2 -> v3 migration rather
 * than a second copy of it. Anything older is refused by name.
 */
const UPGRADABLE_SNAPSHOT_VERSION = 2

function upgradeV2(snapshot: Snapshot): Snapshot {
  const ledger = migrateLedgerV2ToV3(
    snapshot as unknown as Parameters<typeof migrateLedgerV2ToV3>[0],
  )
  return { ...snapshot, ...ledger, version: SNAPSHOT_VERSION }
}

export type ImportResult = { ok: true } | { ok: false; errors: string[] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseSnapshot(
  json: string,
): { ok: true; snapshot: Snapshot } | { ok: false; errors: string[] } {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, errors: ['Invalid JSON format'] }
  }

  if (!isRecord(parsed)) {
    return { ok: false, errors: ['Snapshot must be a JSON object'] }
  }

  const errors: string[] = []

  if (typeof parsed['version'] !== 'number') {
    errors.push('Snapshot missing or invalid "version" field')
  } else if (
    parsed['version'] !== SNAPSHOT_VERSION &&
    parsed['version'] !== UPGRADABLE_SNAPSHOT_VERSION
  ) {
    // Named as a version mismatch rather than left to fail as a dozen invariant
    // violations further down, which is one root cause reported a dozen times.
    errors.push(
      `Snapshot version ${parsed['version']} is not supported — this app reads versions ${UPGRADABLE_SNAPSHOT_VERSION} and ${SNAPSHOT_VERSION}`,
    )
  }
  if (typeof parsed['exportedAt'] !== 'string') {
    errors.push('Snapshot missing or invalid "exportedAt" field')
  }
  if (!Array.isArray(parsed['categories'])) {
    errors.push('Snapshot missing or invalid "categories" field')
  }
  if (!Array.isArray(parsed['creditCards'])) {
    errors.push('Snapshot missing or invalid "creditCards" field')
  }
  if (
    !isRecord(parsed['incomes']) ||
    !Object.values(parsed['incomes']).every((v) => Array.isArray(v))
  ) {
    errors.push('Snapshot missing or invalid "incomes" field')
  }
  if (
    !isRecord(parsed['expenses']) ||
    !Object.values(parsed['expenses']).every((v) => Array.isArray(v))
  ) {
    errors.push('Snapshot missing or invalid "expenses" field')
  }
  if (
    !isRecord(parsed['savingsEntries']) ||
    !Object.values(parsed['savingsEntries']).every((v) => Array.isArray(v))
  ) {
    errors.push('Snapshot missing or invalid "savingsEntries" field')
  }
  if (!Array.isArray(parsed['recurrences'])) {
    errors.push('Snapshot missing or invalid "recurrences" field')
  }
  if (!Array.isArray(parsed['installments'])) {
    errors.push('Snapshot missing or invalid "installments" field')
  }
  if (!Array.isArray(parsed['goals'])) {
    errors.push('Snapshot missing or invalid "goals" field')
  }
  if (typeof parsed['horizon'] !== 'string') {
    errors.push('Snapshot missing or invalid "horizon" field')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  const snapshot = parsed as Snapshot
  if (snapshot.version !== UPGRADABLE_SNAPSHOT_VERSION) return { ok: true, snapshot }
  // The upgrade runs over rows nothing has checked yet; a malformed one (a
  // `null` expense) is reported as an error, never thrown out of the import.
  try {
    return { ok: true, snapshot: upgradeV2(snapshot) }
  } catch {
    return { ok: false, errors: ['Snapshot version 2 could not be upgraded: a row is malformed'] }
  }
}

export function commitSnapshot(
  snapshot: Snapshot,
  stores: {
    setLedger: (s: LedgerData) => void
    setCatalog: (s: CatalogData) => void
    setPlanning: (s: PlanningData) => void
  },
): ImportResult {
  const validationResult = validate(snapshot)
  if (!validationResult.ok) {
    return {
      ok: false,
      errors: validationResult.violations.map((v) => `${v.entity} ${v.id}: ${v.reason}`),
    }
  }

  stores.setCatalog({
    categories: snapshot.categories,
    creditCards: snapshot.creditCards,
  })

  stores.setLedger({
    incomes: snapshot.incomes,
    expenses: snapshot.expenses,
    savingsEntries: snapshot.savingsEntries,
    recurrences: snapshot.recurrences,
    horizon: snapshot.horizon,
  })

  stores.setPlanning({
    installments: snapshot.installments,
    goals: snapshot.goals,
  })

  return { ok: true }
}
