import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Search } from 'lucide-react'
import { resolveIcon } from '@/lib/resolve-icon'
import { cn } from '@/lib/utils'
import { useIconNames } from './pickerNames'

/**
 * The grid's two drawn shapes: the category form's eight columns under a
 * search field (`categorias.card.html`), and the goal form's ten with none
 * (`metas.card.html`). Static class names, so Tailwind can see them.
 */
const GRID_CLASS = { 8: 'grid-cols-8', 10: 'grid-cols-10' } as const

/** Accents, case and punctuation aside: "onibus" finds "Ônibus", "wifi" finds "Wi-Fi". */
const searchKey = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\p{Diacritic}\p{Punctuation}]/gu, '')
    .toLowerCase()

type IconPickerProps = {
  /** Curated, screen-owned list of kebab-case lucide icon names (e.g. 'shopping-cart'). */
  iconNames: readonly string[]
  value: string
  onChange: (icon: string) => void
  label: string
  /** Columns in the grid. Eight by default, the category form's. */
  columns?: keyof typeof GRID_CLASS
} & (
  | { searchable?: true; searchPlaceholder: string; emptyMessage: string }
  /** The goal form's list is short enough to see whole: no search field. */
  | { searchable: false; searchPlaceholder?: never; emptyMessage?: never }
)

/**
 * ponytail: roving tabindex covers the four arrow keys, not the full APG grid
 * pattern (Home/End, wraparound) — add those when a real user asks for them.
 */
export function IconPicker({
  iconNames,
  value,
  onChange,
  label,
  columns = 8,
  searchable = true,
  searchPlaceholder,
  emptyMessage,
}: IconPickerProps) {
  const names = useIconNames()
  const [query, setQuery] = useState('')
  const gridRef = useRef<HTMLDivElement>(null)

  // Resolved up front, not just filtered by query: a name `resolveIcon`
  // cannot map to a component (not in the static registry — renamed,
  // removed, or simply never added) must never count as a match — it
  // renders nothing, so counting it left the grid open with no buttons in
  // it, and made the empty state impossible to reach when it was the only
  // "hit".
  const filtered = useMemo(() => {
    const needle = searchKey(query.trim())
    return iconNames
      .filter((name) => searchKey(names[name] ?? name).includes(needle))
      .map((name) => [name, resolveIcon(name)] as const)
      .filter((entry): entry is [string, NonNullable<(typeof entry)[1]>] => {
        if (entry[1]) return true
        if (import.meta.env.DEV) {
          console.warn(
            `[IconPicker] "${entry[0]}" is not in the icon registry (src/lib/resolve-icon.ts).`,
          )
        }
        return false
      })
  }, [iconNames, names, query])

  const rovingTarget = filtered.some(([name]) => name === value) ? value : filtered[0]?.[0]

  function handleGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // The drawn columns, which a coarse pointer changes. Empty where there is no layout.
    const drawn = getComputedStyle(event.currentTarget).gridTemplateColumns
    const perRow = /px/.test(drawn) ? drawn.split(' ').length : columns
    const delta = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: perRow,
      ArrowUp: -perRow,
    }[event.key]
    if (delta === undefined) return

    const buttons = Array.from(gridRef.current?.querySelectorAll('button') ?? [])
    const next = buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + delta]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {searchable ? (
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2 top-1/2 size-icon-xs -translate-y-1/2 text-foreground-subtle"
          />
          <input
            type="text"
            className="w-full rounded-md border border-border-strong bg-surface py-2 pr-3 pl-8 text-body text-foreground transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
            aria-label={label}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      ) : null}

      {filtered.length > 0 ? (
        <div
          ref={gridRef}
          className={cn(
            'grid max-h-30 gap-1 overflow-y-auto p-1 pointer-coarse:max-h-42 pointer-coarse:grid-cols-touch',
            GRID_CLASS[columns],
          )}
          role="group"
          aria-label={label}
          onKeyDown={handleGridKeyDown}
        >
          {filtered.map(([name, Icon]) => {
            return (
              <button
                key={name}
                type="button"
                className="flex aspect-square cursor-pointer items-center justify-center rounded-sm border border-border bg-surface text-foreground-muted transition-colors duration-fast ease-settle hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none data-selected:border-primary data-selected:bg-primary-tint data-selected:text-primary-text"
                data-selected={name === value || undefined}
                aria-label={names[name] ?? name}
                aria-pressed={name === value}
                tabIndex={name === rovingTarget ? 0 : -1}
                onClick={() => onChange(name)}
              >
                <Icon aria-hidden className="size-icon-sm" />
              </button>
            )
          })}
        </div>
      ) : (
        <p className="m-0 p-1 text-caption text-foreground-muted">{emptyMessage}</p>
      )}
    </div>
  )
}
