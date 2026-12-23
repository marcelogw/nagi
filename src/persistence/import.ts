import { isTimestamp } from '@/domain/date'
import { validate } from '@/domain/invariants'
import type { CatalogData } from '@/stores/catalog-store'
import type { LedgerData } from '@/stores/ledger-store'
import type { PlanningData } from '@/stores/planning-store'
import { SNAPSHOT_VERSION, type Snapshot } from './export'
import { migrateLedgerV2ToV3, migrateLedgerV3ToV4, migratePlanningV1ToV2 } from './migrations'

/**
 * Each older snapshot version still read, and the step that lifts it one
 * version up. A step reuses the store's own migration for the half that
 * changed, never a second copy of it: v2 differs from v3 only in the ledger,
 * v3 from v4 only in the planning half, v4 from v5 only in the ledger. Anything older is refused by name.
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
  4: (snapshot) => ({
    ...snapshot,
    ...migrateLedgerV3ToV4(snapshot as unknown as Parameters<typeof migrateLedgerV3ToV4>[0]),
    version: 5,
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

/**
 * Why a file was refused, for a screen to word. `errors` says it in detail, in
 * English, for a bug report.
 *
 * - `unreadable`: not JSON, or not the shape of a snapshot
 * - `unsupported-version`: a snapshot, of a version with no way up to this one
 * - `invalid`: a snapshot whose rows break an invariant or are malformed
 * - `not-saved`: a good file this device could not store; nothing was changed
 */
export type ImportFailureReason = 'unreadable' | 'unsupported-version' | 'invalid' | 'not-saved'

export type ImportFailure = { ok: false; reason: ImportFailureReason; errors: string[] }

export type ImportResult = { ok: true } | ImportFailure

export type ReadResult = { ok: true; snapshot: Snapshot } | ImportFailure

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseSnapshot(json: string): ReadResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { ok: false, reason: 'unreadable', errors: ['Invalid JSON format'] }
  }

  if (!isRecord(parsed)) {
    return { ok: false, reason: 'unreadable', errors: ['Snapshot must be a JSON object'] }
  }

  const errors: string[] = []
  let reason: ImportFailureReason = 'unreadable'

  if (typeof parsed['version'] !== 'number') {
    errors.push('Snapshot missing or invalid "version" field')
  } else if (!READABLE_VERSIONS.includes(parsed['version'])) {
    // Named as a version mismatch rather than left to fail as a dozen invariant
    // violations further down, which is one root cause reported a dozen times.
    // Only for something that looks like a snapshot: other apps number their
    // files too.
    if (isTimestamp(parsed['exportedAt']) && Array.isArray(parsed['categories'])) {
      reason = 'unsupported-version'
    }
    errors.push(
      `Snapshot version ${parsed['version']} is not supported — this app reads versions ${READABLE_VERSIONS.join(', ')}`,
    )
  }
  if (!isTimestamp(parsed['exportedAt'])) {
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

  // Older versions have none: the upgrade adds it.
  if (
    parsed['version'] === SNAPSHOT_VERSION &&
    (!isRecord(parsed['cardBills']) ||
      !Object.values(parsed['cardBills']).every((v) => Array.isArray(v)))
  ) {
    errors.push('Snapshot missing or invalid "cardBills" field')
  }

  if (errors.length > 0) {
    return { ok: false, reason, errors }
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
      reason: 'invalid',
      errors: [`Snapshot version ${snapshot.version} could not be upgraded: a row is malformed`],
    }
  }
}

/** Every invariant, over a snapshot whose rows may be any JSON at all. */
export function checkSnapshot(snapshot: Snapshot): ImportResult {
  let result: ReturnType<typeof validate>
  try {
    result = validate(snapshot)
  } catch {
    // The validator reads rows as typed; a `null` one throws out of it.
    return {
      ok: false,
      reason: 'invalid',
      errors: ['Snapshot could not be checked: a row is malformed'],
    }
  }
  if (result.ok) return { ok: true }
  return {
    ok: false,
    reason: 'invalid',
    errors: result.violations.map((v) => `${v.entity} ${v.id}: ${v.reason}`),
  }
}

/**
 * A backup file's text, read and checked in full without touching a store — so
 * a screen can refuse a bad file before it asks whether to replace anything.
 */
export function readSnapshot(json: string): ReadResult {
  const parsed = parseSnapshot(json)
  if (!parsed.ok) return parsed
  const checked = checkSnapshot(parsed.snapshot)
  return checked.ok ? parsed : checked
}

export function commitSnapshot(
  snapshot: Snapshot,
  stores: {
    setLedger: (s: LedgerData) => void
    setCatalog: (s: CatalogData) => void
    setPlanning: (s: PlanningData) => void
  },
): ImportResult {
  const checked = checkSnapshot(snapshot)
  if (!checked.ok) return checked

  stores.setCatalog({
    categories: snapshot.categories,
    creditCards: snapshot.creditCards,
  })

  stores.setLedger({
    incomes: snapshot.incomes,
    expenses: snapshot.expenses,
    savingsEntries: snapshot.savingsEntries,
    recurrences: snapshot.recurrences,
    cardBills: snapshot.cardBills,
    horizon: snapshot.horizon,
  })

  stores.setPlanning({
    installments: snapshot.installments,
    goals: snapshot.goals,
  })

  return { ok: true }
}
