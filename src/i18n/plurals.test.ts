import { describe, expect, it } from 'vitest'
import { createTranslator } from 'use-intl'
import { messagesFor } from '@/test/messages'
import { APP_TIME_ZONE, type Locale } from './locales'

// CLDR files 0 under `one` in Portuguese, so a plural without an exact `=0`
// branch rendered "0 cartão". `check-messages` refuses such a plural; this
// pins what each count actually renders.

function translate(locale: Locale, key: string, count: number) {
  const t = createTranslator({ locale, messages: messagesFor(locale), timeZone: APP_TIME_ZONE })
  return t(key as never, { count } as never)
}

describe.each([
  [
    'cards.screen.subtitle',
    { en: ['0 cards', '1 card', '2 cards'], 'pt-BR': ['0 cartões', '1 cartão', '2 cartões'] },
  ],
  [
    'cards.screen.activeInstallments',
    {
      en: ['0 active installments', '1 active installment', '2 active installments'],
      'pt-BR': ['0 parcelamentos ativos', '1 parcelamento ativo', '2 parcelamentos ativos'],
    },
  ],
  [
    'categories.screen.subtitle',
    {
      en: ['0 categories', '1 category', '2 categories'],
      'pt-BR': ['0 categorias', '1 categoria', '2 categorias'],
    },
  ],
] as const)('%s', (key, expected) => {
  it.each(Object.entries(expected))('counts 0, 1 and 2 in %s', (locale, [zero, one, two]) => {
    expect([0, 1, 2].map((n) => translate(locale as Locale, key, n))).toEqual([zero, one, two])
  })
})
