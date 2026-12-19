import { describe, expect, it } from 'vitest'
import { cn } from './utils'

describe('cn', () => {
  // The type roles are font sizes. Unknown to tailwind-merge, they read as
  // colours, and the second of `text-caption text-foreground-muted` silently
  // removed the first.
  it('keeps a type role beside a text colour, in either order', () => {
    expect(cn('text-foreground-muted', 'text-caption')).toBe('text-foreground-muted text-caption')
    expect(cn('text-subhead', 'text-success-text')).toBe('text-subhead text-success-text')
  })

  it('still lets a later type role replace an earlier one', () => {
    expect(cn('text-body', 'text-caption')).toBe('text-caption')
  })
})
