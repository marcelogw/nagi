import { describe, expect, it } from 'vitest'
import { CARD_COLOR_SWATCHES } from '@/components/cards/cardColors'
import {
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_ICON_CHOICES,
} from '@/components/categories/categoryLabels'
import { GOAL_ICON_CHOICES } from '@/components/goals/goalIcons'
import { render } from '@/test/render'
import { useColorNames, useIconNames } from './pickerNames'

/** What a hook returns, in English. */
function namesFrom(useNames: () => Record<string, string>) {
  let names: Record<string, string> = {}
  function Probe() {
    names = useNames()
    return null
  }
  render(<Probe />)
  return names
}

describe('picker names', () => {
  it.each([
    ['card', CARD_COLOR_SWATCHES],
    ['category', CATEGORY_COLOR_SWATCHES],
  ])('names every %s colour, no two alike', (_, colors) => {
    const all = namesFrom(useColorNames)
    const names = colors.map((color) => all[color])

    expect(names).not.toContain(undefined)
    expect(new Set(names).size).toBe(colors.length)
  })

  it.each([
    ['category', CATEGORY_ICON_CHOICES],
    ['goal', GOAL_ICON_CHOICES],
  ])('names every %s icon, no two alike', (_, icons) => {
    const all = namesFrom(useIconNames)
    const names = icons.map((icon) => all[icon])

    expect(names).not.toContain(undefined)
    expect(new Set(names).size).toBe(icons.length)
  })
})
