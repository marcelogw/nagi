import { describe, expect, it } from 'vitest'
import { GOAL_DEFAULT_ICON } from '@/domain/goal-form'
import { resolveIcon } from '@/lib/resolve-icon'
import { GOAL_ICON_CHOICES } from './goalIcons'

describe('GOAL_ICON_CHOICES', () => {
  it('holds only icons the registry can draw', () => {
    expect(GOAL_ICON_CHOICES.filter((name) => resolveIcon(name) === undefined)).toEqual([])
  })

  it('starts with the icon a new goal gets', () => {
    expect(GOAL_ICON_CHOICES[0]).toBe(GOAL_DEFAULT_ICON)
  })
})
