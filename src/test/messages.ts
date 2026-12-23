import type { Locale, Messages } from '@/i18n/locales'
import en from '@/i18n/messages/en.json'
import ptBR from '@/i18n/messages/pt-BR.json'

// The app fetches a catalogue when it needs one; a test wants the copy at hand
// to compare the screen with. Typed by `Locale`, so a language added to the
// registry and not here does not compile.
const CATALOGUES: Record<Locale, Messages> = { en, 'pt-BR': ptBR }

export function messagesFor(locale: Locale): Messages {
  return CATALOGUES[locale]
}
