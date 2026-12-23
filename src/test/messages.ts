import type { Locale, Messages } from '@/i18n/locales'

// The app fetches a catalogue when it needs one; a test wants the copy at hand
// to compare the screen with. A locale with none, which a formatter test may
// ask for, reads `en`.
const CATALOGUES = import.meta.glob<Messages>('../i18n/messages/*.json', {
  eager: true,
  import: 'default',
})

export function messagesFor(locale: Locale): Messages {
  return (CATALOGUES[`../i18n/messages/${locale}.json`] ??
    CATALOGUES['../i18n/messages/en.json']) as Messages
}
