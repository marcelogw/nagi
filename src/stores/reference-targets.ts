import { addedReferences, assertReferencesResolve, type Reference } from '@/domain/references'
import type { ReferenceTargets } from '@/domain/references'

/**
 * What exists for a stored id to name, read across the stores. The ledger
 * names the catalog's categories and cards and the planning store's goals, and
 * both of those stores import the ledger; each one hands its half over here,
 * so the ledger can check a write without a cycle.
 */
type Sources = {
  catalog: () => Pick<ReferenceTargets, 'categories' | 'creditCards'>
  planning: () => Pick<ReferenceTargets, 'goals'>
}

const sources: Partial<Sources> = {}

/** Called once by each store that holds something others name. */
export function provideReferenceTargets<K extends keyof Sources>(store: K, read: Sources[K]) {
  sources[store] = read
}

/** Throws a not-found error when one of `references` names what no longer exists. */
export function assertReferencesExist(references: readonly Reference[]): void {
  if (references.length === 0) return
  const { catalog, planning } = sources
  // Every screen loads all the stores (`hydrated-stores.ts`), so this is a
  // mistake in the code: passing the write unchecked would hide it.
  if (catalog === undefined || planning === undefined) {
    throw new Error('A write names a category, card or goal before their stores are loaded')
  }
  assertReferencesResolve(references, { ...catalog(), ...planning() })
}

/**
 * The check every write goes through: whatever `next` names and `current` did
 * not has to exist. Only what is new, so a record that already names something
 * missing can still be changed or deleted.
 */
export function assertNoNewDanglingReference(
  current: readonly Reference[],
  next: readonly Reference[],
): void {
  assertReferencesExist(addedReferences(current, next))
}
