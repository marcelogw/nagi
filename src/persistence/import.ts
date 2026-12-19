import { validate } from '@/domain/invariants'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { PlanningData } from '@/stores/planning-store'
import { SNAPSHOT_VERSION, type Snapshot } from './export'
import { migrateLedgerV2ToV3, migratePlanningV1ToV2 } from './migrations'

/**
 * Each older snapshot version still read, and the step that lifts it one
 * version up. A step reuses the store's own migration for the half that
 * changed, never a second copy of it: v2 differs from v3 only in the ledger,
 * v3 from v4 only in the planning half. Anything older is refused by name.
 */
const SNAPSHOT_UPGRADES: Record<number, (snapshot: Snapshot) => Snapshot> = {
  2: (snapshot) => ({
    ...snapshot,
    ...migrateLedgerV2ToV3(snapshot as unknown as Parameters<typeof migrateLedgerV2ToV3>[0]),
    version: 3,
  }),
  3: (snapshot) => ({
    ...snapshot,
    ...migratePlanningV1ToV2(snapshot as unknown as Parameters<typeof migratePlanningV1ToV2>[0]),
    version: 4,
  }),
}

const READABLE_VERSIONS = [...Object.keys(SNAPSHOT_UPGRADES).map(Number), SNAPSHOT_VERSION]

function upgrade(snapshot: Snapshot): Snapshot {
  let current = snapshot
  while (current.version !== SNAPSHOT_VERSION) {
    const step = SNAPSHOT_UPGRADES[current.version]
    if (!step) throw new Error(`No snapshot upgrade from version ${current.version}`)
    current = step(current)
  }
  return current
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
  } else if (!READABLE_VERSIONS.includes(parsed['version'])) {
    // Named as a version mismatch rather than left to fail as a dozen invariant
    // violations further down, which is one root cause reported a dozen times.
    errors.push(
      `Snapshot version ${parsed['version']} is not supported — this app reads versions ${READABLE_VERSIONS.join(', ')}`,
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
  if (snapshot.version === SNAPSHOT_VERSION) return { ok: true, snapshot }
  // The upgrade runs over rows nothing has checked yet; a malformed one (a
  // `null` expense) is reported as an error, never thrown out of the import.
  try {
    return { ok: true, snapshot: upgrade(snapshot) }
  } catch {
    return {
      ok: false,
      errors: [`Snapshot version ${snapshot.version} could not be upgraded: a row is malformed`],
    }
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
