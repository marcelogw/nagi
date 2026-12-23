import { useId } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The colour a segment takes when chosen. `neutral` is the plain surface every
 * drawn control uses; the entry form's type control tints its two money
 * segments by what they mean — income on the success tint, saving on the
 * primary tint (`overlays.card.html`).
 */
export type SegmentTone = 'neutral' | 'income' | 'primary'

export type SegmentedOption<T extends string> = {
  value: T
  label: string
  /** A Lucide icon before the label, as the entry form's segments draw one. */
  icon?: LucideIcon
  tone?: SegmentTone
}

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Accessible name of the group — the visible label beside it, repeated. */
  label: string
  /**
   * The smaller control a card's own head carries (`painel.card.html`, the
   * donut). Only from 960px up: below it the control is the same as any other.
   */
  compact?: boolean
  'data-testid'?: string
}

/** The chosen segment's fill and text, by tone. */
const CHECKED: Record<SegmentTone, string> = {
  neutral: 'has-checked:bg-surface has-checked:text-foreground',
  income: 'has-checked:bg-success-tint has-checked:text-success-text',
  primary: 'has-checked:bg-primary-tint has-checked:text-primary-text',
}

/**
 * The icon's colour. Chosen, it is the segment's text colour — the tint rule.
 * Not chosen, a tinted segment keeps its meaning in the icon alone: income in
 * `--income`, saving in `--primary`, as the artefact draws it.
 */
const ICON_IDLE: Record<SegmentTone, string> = {
  neutral: '',
  income: 'text-income',
  primary: 'text-primary',
}

/**
 * One choice out of a few, all visible at once — drawn in
 * `categorias.card.html` (the Balde control) and reused by the entry form.
 *
 * Native radios underneath, visually hidden: arrow-key movement, a single tab
 * stop and the checked state come from the platform instead of from code. The
 * mockup's 3px track inset and 7px segment padding snap to the 4px grid, as
 * the `ListRow` density decision did with its own off-grid values; so does the
 * artefact's 15px segment icon, to `--icon-xs`.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  compact = false,
  'data-testid': testId,
}: SegmentedControlProps<T>) {
  const name = useId()

  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      className="flex gap-1 rounded-md bg-surface-muted p-1"
    >
      {options.map((option) => {
        const tone = option.tone ?? 'neutral'
        const checked = option.value === value
        const Icon = option.icon
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex flex-1 cursor-pointer touch-area items-center justify-center gap-1.5 rounded-sm p-2 text-body font-semibold text-foreground-muted transition-colors duration-fast ease-settle not-has-checked:hover:text-foreground has-checked:shadow-xs has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-ring motion-reduce:transition-none',
              compact && 'wide:px-2.5 wide:py-1 wide:text-caption wide:font-semibold',
              CHECKED[tone],
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
            />
            {Icon ? (
              <Icon
                aria-hidden
                className={cn('size-icon-xs shrink-0', !checked && ICON_IDLE[tone])}
              />
            ) : null}
            {option.label}
          </label>
        )
      })}
    </div>
  )
}
