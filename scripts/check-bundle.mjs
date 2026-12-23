#!/usr/bin/env node
/**
 * Bundle budget.
 *
 * Not a performance target — a tripwire. Nobody notices a dependency that adds
 * 300 KB until the app is slow on the connection it was meant to be calm on,
 * and by then it is load-bearing. The budget is deliberately loose: it should
 * never fire for ordinary feature work, only for something that arrived by
 * accident.
 *
 * Gzipped, because that is what the user downloads.
 *
 * JavaScript is measured in two parts, read from Vite's manifest:
 *
 * - **The first download** — the entry chunk and every chunk it imports
 *   statically, plus one message catalogue, the largest: the app fetches only
 *   the language in use, but draws nothing without it. This is what stands
 *   between opening Nagi and seeing the month, and it holds the budget the
 *   whole app used to share.
 * - **Each chunk loaded later** — a route's screen, fetched on the way to it.
 *   Every one has its own, smaller cap, so a heavy dependency that lands behind
 *   a lazy route still trips the wire instead of hiding there.
 *
 * Summing every file instead would make splitting pointless: a screen moved
 * out of the first download would cost exactly as much as before.
 *
 * Raising a budget is a real decision. Do it in a commit that says what was
 * added and why it earns the room, not as a drive-by to get CI green.
 */
import { existsSync, globSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { basename, join } from 'node:path'

const DIST = 'dist'
const MANIFEST = join(DIST, '.vite', 'manifest.json')

/** Where the manifest keeps the languages, one chunk each. */
const CATALOGUES = 'src/i18n/messages/'

const BUDGETS_KB = {
  initialJs: 200,
  lazyChunk: 50,
  css: 50,
}

const gzipKb = (file) => gzipSync(readFileSync(file)).length / 1024

/**
 * Split the manifest's JavaScript into the first download and the rest.
 *
 * Walks `imports` (static) from every entry; `dynamicImports` are where the
 * walk stops, since the browser fetches those only when the code asks.
 */
export function splitChunks(manifest) {
  const initial = new Set()
  const visit = (key) => {
    const chunk = manifest[key]
    if (!chunk || initial.has(chunk.file)) return
    initial.add(chunk.file)
    for (const next of chunk.imports ?? []) visit(next)
  }
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key)

  const catalogues = Object.entries(manifest)
    .filter(([key]) => key.startsWith(CATALOGUES))
    .map(([, chunk]) => chunk.file)

  const lazy = new Set()
  for (const chunk of Object.values(manifest)) {
    if (chunk.file.endsWith('.js') && !initial.has(chunk.file) && !catalogues.includes(chunk.file))
      lazy.add(chunk.file)
  }
  return { initial: [...initial], catalogues, lazy: [...lazy] }
}

export function measure(dist = DIST) {
  const manifest = JSON.parse(readFileSync(join(dist, '.vite', 'manifest.json'), 'utf8'))
  const { initial, catalogues, lazy } = splitChunks(manifest)
  const size = (files) => files.reduce((sum, f) => sum + gzipKb(join(dist, f)), 0)
  const largestCatalogue = Math.max(0, ...catalogues.map((file) => size([file])))
  const css = globSync(join(dist, 'assets', '*.css'))

  return [
    {
      label: 'JavaScript, first download',
      limitKb: BUDGETS_KB.initialJs,
      totalKb: size(initial) + largestCatalogue,
    },
    ...lazy.map((file) => ({
      label: `JavaScript, loaded later (${basename(file)})`,
      limitKb: BUDGETS_KB.lazyChunk,
      totalKb: size([file]),
    })),
    {
      label: 'CSS',
      limitKb: BUDGETS_KB.css,
      totalKb: css.reduce((sum, f) => sum + gzipKb(f), 0),
    },
  ].map((r) => ({ ...r, over: r.totalKb > r.limitKb }))
}

function main() {
  if (!existsSync(MANIFEST)) {
    console.error('check-bundle: no dist/.vite/manifest.json. Run `npm run build` first.')
    process.exit(1)
  }

  const results = measure()
  for (const { label, totalKb, limitKb, over } of results) {
    const line = `${label}: ${totalKb.toFixed(1)} KB gzipped of ${limitKb} KB budget`
    if (over) console.error(`OVER — ${line}`)
    else console.log(`ok   — ${line}`)
  }

  if (results.some((r) => r.over)) {
    console.error(
      '\nBundle budget exceeded. Either the addition is not worth its weight, or the ' +
        'budget moves in a commit that argues for it.',
    )
    process.exit(1)
  }
}

if (import.meta.filename === process.argv[1]) main()
