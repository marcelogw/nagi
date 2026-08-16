import type { StorageAdapter } from './storage-adapter'

export type Migration<From = unknown, To = unknown> = (state: From) => To

/**
 * One store's migrations, keyed by the version each one migrates *from*.
 *
 * Per store, never global. A single registry keyed by version alone means the
 * catalogue's `1 -> 2` runs over ledger state the moment both stores reach v2,
 * and the key that decides it — the version — is the one thing they share.
 */
export type MigrationRegistry = Record<number, Migration<unknown, unknown>>

export class MissingMigrationError extends Error {
  readonly version: number

  constructor(version: number) {
    super(`Missing migration for version: ${version}`)
    this.name = 'MissingMigrationError'
    this.version = version
  }
}

export type MigrateParams<T> = {
  key: string
  storedVersion: number
  targetVersion: number
  state: T
  now: () => number
  adapter: StorageAdapter
  /** Required, and the caller's own — see `MigrationRegistry`. */
  migrations: MigrationRegistry
}

/**
 * Runs versioned state migrations for persisted Zustand stores.
 *
 * Backs up pre-migration state before applying migrations, keeps at most 3 backups,
 * and executes migrations sequentially without mutating input state.
 */
export async function migrate<T>(params: MigrateParams<T>): Promise<T> {
  const { key, storedVersion, targetVersion, state, now, adapter, migrations } = params

  if (storedVersion === targetVersion) {
    return state
  }

  await adapter.writeBackup(key, state, now())
  await adapter.pruneBackups(key, 3)

  let currentState: unknown = state

  for (let version = storedVersion; version < targetVersion; version++) {
    const migrationFn = migrations[version]
    if (!migrationFn) {
      throw new MissingMigrationError(version)
    }

    currentState = migrationFn(currentState)
  }

  return currentState as T
}
