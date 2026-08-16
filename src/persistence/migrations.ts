import type { MigrationRegistry } from './migrate'

/**
 * One registry per persisted store, each keyed by the version it migrates from.
 *
 * They live together rather than inside their stores so the set is readable in
 * one place — the failure this file exists to prevent is two stores at the same
 * version running each other's migration, and that is invisible when each half
 * sits in a different file.
 */

export const CATALOG_MIGRATIONS: MigrationRegistry = {}

export const LEDGER_MIGRATIONS: MigrationRegistry = {}

export const PLANNING_MIGRATIONS: MigrationRegistry = {}
