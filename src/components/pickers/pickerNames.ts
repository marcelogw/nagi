import { useMemo } from 'react'
import { useTranslations } from 'use-intl'

/**
 * What a screen reader says for each swatch and icon the pickers offer, and
 * what the icon search looks through. One literal key each, so
 * `scripts/check-messages.mjs` can trace them. A colour or icon added to a
 * screen's list gets its name here in the same change (`pickerNames.test.tsx`).
 */
export function useColorNames(): Record<string, string> {
  const t = useTranslations('colorPicker')
  return {
    'oklch(0.64 0.10 168)': t('seaGreen'),
    'oklch(0.63 0.10 145)': t('green'),
    'oklch(0.62 0.10 250)': t('blue'),
    'oklch(0.62 0.11 285)': t('lavender'),
    'oklch(0.64 0.10 210)': t('turquoise'),
    'oklch(0.64 0.11 25)': t('red'),
    'oklch(0.63 0.10 95)': t('mustard'),
    'oklch(0.62 0.11 300)': t('purple'),
    'oklch(0.63 0.11 350)': t('pink'),
  }
}

export function useIconNames(): Record<string, string> {
  const t = useTranslations('iconPicker')
  return useMemo(
    () => ({
      tag: t('tag'),
      'shopping-cart': t('shopping-cart'),
      house: t('house'),
      utensils: t('utensils'),
      coffee: t('coffee'),
      fuel: t('fuel'),
      car: t('car'),
      bus: t('bus'),
      'plug-zap': t('plug-zap'),
      wifi: t('wifi'),
      'credit-card': t('credit-card'),
      briefcase: t('briefcase'),
      gift: t('gift'),
      'piggy-bank': t('piggy-bank'),
      landmark: t('landmark'),
      'heart-pulse': t('heart-pulse'),
      pill: t('pill'),
      'graduation-cap': t('graduation-cap'),
      plane: t('plane'),
      shirt: t('shirt'),
      dumbbell: t('dumbbell'),
      film: t('film'),
      'book-open': t('book-open'),
      cat: t('cat'),
      target: t('target'),
      shield: t('shield'),
      laptop: t('laptop'),
      heart: t('heart'),
      baby: t('baby'),
      'tree-palm': t('tree-palm'),
      bike: t('bike'),
      smartphone: t('smartphone'),
      camera: t('camera'),
      sofa: t('sofa'),
      wrench: t('wrench'),
      sparkles: t('sparkles'),
    }),
    [t],
  )
}
