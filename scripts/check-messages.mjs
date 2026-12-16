#!/usr/bin/env node
/**
 * Message-catalogue checks.
 *
 * Two failures, one root cause. The app Nagi replaces shipped a fully
 * translated set of dashboard keys that nothing referenced, sitting above 700
 * lines of hardcoded text — and, separately, two keys that existed in one
 * locale only, so those strings silently fell back for everyone else.
 *
 * Neither is visible in review. Both are trivial to see mechanically:
 *
 *   1. every locale defines exactly the keys `en` defines — no more, no fewer
 *   2. every key `en` defines is referenced somewhere in the source
 *   3. in a locale whose plural rules file 0 under `one`, every plural that
 *      has a `one` branch also has an exact `=0` branch
 *
 * The third is the same kind of silent failure. CLDR puts 0 in `one` for
 * Portuguese (`i = 0,1`), so `{count, plural, one {# cartão} other {# cartões}}`
 * renders "0 cartão" — correct in English, wrong here, and invisible to anyone
 * reading the source catalogue. The rule is asked of `Intl.PluralRules`, not
 * hardcoded to pt-BR, so a language added later is held to it if it needs it.
 *
 * `en` is the source locale and the naming authority. The registry is a list,
 * not a pair: adding a language means dropping in a file, and this check then
 * holds it to the same key set as the rest.
 */
import { globSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'

const MESSAGES = 'src/i18n/messages/*.json'
const SOURCE_LOCALE = 'en'
const SOURCES = 'src/**/*.{ts,tsx}'

/** Flattens `{ app: { title: 'x' } }` to `['app.title']`. */
function leafKeys(value, prefix = '') {
  if (typeof value !== 'object' || value === null) return [prefix]

  const entries = Object.entries(value)
  // An empty group is a leaf, not nothing. Recursing into it would return no
  // keys at all, so `{ "app": {} }` in one locale and a populated `app` in
  // another would silently agree.
  if (entries.length === 0) return [prefix]

  return entries.flatMap(([key, nested]) => leafKeys(nested, prefix ? `${prefix}.${key}` : key))
}

function leafEntries(value, prefix = '') {
  if (typeof value === 'string') return [[prefix, value]]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, nested]) =>
    leafEntries(nested, prefix ? `${prefix}.${key}` : key),
  )
}

function loadCatalogues(pattern) {
  return globSync(pattern).map((path) => {
    const content = JSON.parse(readFileSync(path, 'utf8'))
    return {
      locale: basename(path, '.json'),
      path,
      keys: new Set(leafKeys(content)),
      entries: leafEntries(content),
    }
  })
}

const PLURAL = /,\s*plural\s*,/g
const ONE = /(^|[\s}])one\s*\{/
const EXACT_ZERO = /=0\s*\{/

/**
 * Each plural in a message, from its `plural,` up to the next one. Checked one
 * by one, so an `=0` in a first plural does not cover a second that lacks it.
 */
function pluralSegments(text) {
  const starts = [...text.matchAll(PLURAL)].map((match) => match.index)
  return starts.map((start, i) => text.slice(start, starts[i + 1]))
}

function zeroSelectsOne(locale) {
  try {
    return new Intl.PluralRules(locale).select(0) === 'one'
  } catch {
    return false // Not a language tag; the key checks report the file anyway.
  }
}

/** Plural messages that would file 0 under `one` in this locale. */
function zeroAsOne({ locale, path, entries }) {
  if (!zeroSelectsOne(locale)) return []
  return entries
    .filter(([, text]) =>
      pluralSegments(text).some((segment) => ONE.test(segment) && !EXACT_ZERO.test(segment)),
    )
    .map(
      ([key]) =>
        `${path}: "${key}" has a \`one\` branch but no \`=0\`. In ${locale}, 0 selects ` +
        `\`one\`, so a count of 0 renders the singular. Add an \`=0\` branch.`,
    )
}

/**
 * Which keys the *product* actually asks for.
 *
 * `useTranslations('app')` binds a namespace and `t('title')` names a key
 * inside it, so neither half is a full path on its own. Both halves are
 * collected and combined. The cross-product is deliberately permissive — two
 * namespaces sharing a key name will mark both as referenced — because a false
 * "used" leaves a dead key in the catalogue, while a false "unused" would fail
 * the build over a key that is fine.
 *
 * Specs are excluded, and that is the whole point of the check rather than a
 * detail of it: a key nothing renders but a test fixture reaches is a dead
 * product string, and counting the fixture as a use would report it as live —
 * exactly the blind spot this exists to close. `app.tagline` was one.
 */
function referencedKeys(pattern) {
  const namespaces = new Set()
  const keys = new Set()
  const dynamic = []

  for (const path of globSync(pattern).filter((file) => !/\.(?:test|spec)\.tsx?$/.test(file))) {
    const source = readFileSync(path, 'utf8')

    for (const [, namespace] of source.matchAll(/useTranslations\(\s*['"]([^'"]+)['"]/g)) {
      namespaces.add(namespace)
    }
    for (const [, key] of source.matchAll(/\bt(?:\.(?:rich|raw|markup))?\(\s*['"]([^'"]+)['"]/g)) {
      keys.add(key)
    }
    // A key built at runtime — t(`total.${kind}`) or t(someVariable) — cannot
    // be resolved here, and every key it might name would then look unused.
    // Reported rather than guessed at: silently skipping would make the check
    // unsound without saying so, and silently failing would reject a key that
    // is fine.
    for (const [match] of source.matchAll(/\bt(?:\.(?:rich|raw|markup))?\(\s*[`a-zA-Z_$]/g)) {
      dynamic.push(`${path}: ${match.trim()}… — key built at runtime`)
    }
  }

  const referenced = new Set(keys)
  for (const namespace of namespaces) {
    for (const key of keys) referenced.add(`${namespace}.${key}`)
  }
  return { referenced, dynamic }
}

/** Globs are parameters so the tests can point the same code at a fixture tree. */
export function check({ messages = MESSAGES, sources = SOURCES } = {}) {
  const catalogues = loadCatalogues(messages)
  const source = catalogues.find((c) => c.locale === SOURCE_LOCALE)
  const problems = []

  if (!source) {
    return [
      `No ${SOURCE_LOCALE}.json in ${messages}. It is the source locale; nothing can be checked against it.`,
    ]
  }

  for (const { locale, path, keys } of catalogues) {
    if (locale === SOURCE_LOCALE) continue

    for (const key of source.keys) {
      if (!keys.has(key)) {
        problems.push(`${path}: missing "${key}" — defined in ${SOURCE_LOCALE}.json`)
      }
    }
    for (const key of keys) {
      if (!source.keys.has(key)) {
        problems.push(
          `${path}: "${key}" is not in ${SOURCE_LOCALE}.json. ` +
            `Add it there first — ${SOURCE_LOCALE} is the naming authority.`,
        )
      }
    }
  }

  for (const catalogue of catalogues) problems.push(...zeroAsOne(catalogue))

  const { referenced, dynamic } = referencedKeys(sources)

  for (const call of dynamic) {
    problems.push(
      `${call}. Use a literal key: a key assembled at runtime cannot be checked, ` +
        `and every key it might name then looks unused.`,
    )
  }

  // Skipped when a dynamic call exists, because the answer would be wrong: the
  // keys that call reaches are indistinguishable from dead ones. The dynamic
  // call is already reported above, so nothing passes quietly.
  if (dynamic.length === 0) {
    for (const key of source.keys) {
      if (!referenced.has(key)) {
        problems.push(
          `${source.path}: "${key}" is defined but never referenced. Delete it, or use it.`,
        )
      }
    }
  }

  return problems
}

function main() {
  const problems = check()

  for (const problem of problems) console.error(problem)

  if (problems.length > 0) {
    console.error(`\n${problems.length} message-catalogue problem(s).`)
    process.exit(1)
  }

  console.log('check-messages: catalogues agree, and every key is used')
}

if (import.meta.filename === process.argv[1]) main()
