import type { CSSProperties } from 'react'

/**
 * The tint behind a category's icon: its own colour, 16% over `--surface`.
 *
 * The colour is user data — one of the curated swatches, stored on the
 * category — so it cannot be a utility class; it is the one inline style a
 * category tile carries. One function so the list row, the form's preview and
 * the picker cannot drift to three different mixes of the same colour.
 */
export function categoryTileStyle(color: string): CSSProperties {
  return { background: `color-mix(in oklab, ${color} 16%, var(--surface))` }
}
