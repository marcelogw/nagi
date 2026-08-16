import type { Category } from '../entities'
import { SYSTEM_CATEGORY_IDS } from '../entities'

/**
 * The three protected categories invariant 4 demands — one per type — as a
 * fresh array per call, so a test that mutates one does not leak into the next.
 *
 * Every hand-built `DomainState` fixture needs all three before any other
 * invariant can be exercised, and inlining them once per test file is how one
 * of them silently goes missing when the set changes again.
 */
export function systemCategories(): Category[] {
  return Object.entries(SYSTEM_CATEGORY_IDS).map(([type, id], index) => ({
    id,
    type: type as Category['type'],
    color: 'brand-ink',
    icon: null,
    isSystem: true,
    order: index,
  }))
}
