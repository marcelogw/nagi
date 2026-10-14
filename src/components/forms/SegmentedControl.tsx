import { useId } from 'react'

export type SegmentedOption<T extends string> = { value: T; label: string }

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Accessible name of the group — the visible label beside it, repeated. */
  label: string
  'data-testid'?: string
}

/**
 * One choice out of a few, all visible at once — drawn in
 * `categorias.card.html` (the Balde control) and reused by the entry form.
 *
 * Native radios underneath, visually hidden: arrow-key movement, a single tab
 * stop and the checked state come from the platform instead of from code. The
 * mockup's 3px track inset and 7px segment padding snap to the 4px grid, as
 * the `ListRow` density decision did with its own off-grid values.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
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
      {options.map((option) => (
        <label
          key={option.value}
          className="flex flex-1 cursor-pointer items-center justify-center rounded-sm p-2 text-body font-semibold text-foreground-muted transition-colors duration-fast ease-settle has-checked:bg-surface has-checked:text-foreground has-checked:shadow-xs has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-ring motion-reduce:transition-none"
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
