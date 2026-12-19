import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * The type roles (`globals.css`, `--text-<role>`) are font sizes. Left
 * undeclared, tailwind-merge reads `text-caption` as a colour, and a colour
 * beside it — `text-foreground-muted` — silently removes it, or it the colour.
 */
const TYPE_ROLES = ['hero', 'display', 'title', 'subhead', 'body', 'caption', 'label']

const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: TYPE_ROLES }] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
