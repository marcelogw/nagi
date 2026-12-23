import type en from './messages/en.json'

// These live outside provider.tsx so that file exports only a component — a
// module mixing the two breaks React Fast Refresh.

/** One catalogue. Every locale has the keys of `en`, which `lint:messages` holds it to. */
export type Messages = typeof en

type LocaleEntry = {
  code: string
  name: string
  load: () => Promise<{ default: Messages }>
}

/**
 * The registered locales.
 *
 * A list, not a pair: adding a language is one message file and one entry here,
 * and nothing else in the app names a locale code. `en` comes first because it
 * is the source locale and the fallback.
 *
 * `name` is the language in itself, and so is not a message: someone who landed
 * in a language they cannot read has to find their own in the list.
 *
 * `load` fetches the catalogue, which is a chunk of its own: only the language
 * in use is downloaded, however many are registered.
 */
export const LOCALES = [
  { code: 'en', name: 'English', load: () => import('./messages/en.json') },
  {
    code: 'pt-BR',
    name: 'Português (Brasil)',
    load: () => import('./messages/pt-BR.json'),
  },
] as const satisfies readonly LocaleEntry[]

export type Locale = (typeof LOCALES)[number]['code']

const SOURCE_LOCALE = LOCALES[0]

/**
 * The timezone dates are formatted in — the runtime's own.
 *
 * A month is a local calendar unit: `monthToDate` builds the first instant of
 * the month in local time, so formatting it anywhere else moves it across the
 * month boundary and prints the wrong month name. Read once, at module load,
 * because `Intl` resolves the same value on every call anyway.
 */
export const APP_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const language = (tag: string) => tag.toLowerCase().split('-')[0]

/**
 * The closest registered locale for a list of browser language tags.
 *
 * Takes the list instead of reading `navigator`, so every branch is testable
 * without stubbing a global. The browser has already ranked the tags, so list
 * order decides first; within one tag an exact code beats a shared base
 * language, which is what stops `pt-BR` resolving to a `pt-PT` that happened to
 * be registered earlier.
 */
export function detectLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const match =
      LOCALES.find((locale) => locale.code.toLowerCase() === tag.toLowerCase()) ??
      // `pt` and `pt-PT` have no entry of their own and are far closer to
      // `pt-BR` than to English.
      LOCALES.find((locale) => language(locale.code) === language(tag))

    if (match) return match.code
  }

  return SOURCE_LOCALE.code
}

const loaded = new Map<Locale, Messages>()

/** The catalogue if it is already here, so a render can use it without waiting. */
export function loadedMessages(code: Locale): Messages | undefined {
  return loaded.get(code)
}

/**
 * Fetches a catalogue once and keeps it. Rejects when it cannot be downloaded.
 * A failure is not kept here, but Chromium keeps it: there, the same `import()`
 * fails until the page is reloaded.
 *
 * `en` is the fallback here too: a persisted code outlives the entry it named.
 */
export async function loadMessages(code: Locale): Promise<Messages> {
  const held = loaded.get(code)
  if (held) return held

  const locale = LOCALES.find((entry) => entry.code === code) ?? SOURCE_LOCALE
  const { default: messages } = await locale.load()
  loaded.set(code, messages)
  return messages
}
