import { useId, type ComponentProps, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type InputProps = Omit<ComponentProps<'input'>, 'children'> & {
  /** Rendered as a real `<label for>`. Omit it only where a surrounding control already names the field. */
  label?: string
  /** A Lucide icon, drawn at `--icon-sm` inside the leading edge of the field. */
  leadingIcon?: ReactNode
  /** A static prefix ("R$") sitting before the value, outside the editable text. */
  prefix?: string
  /** Helper text under the field. With `invalid` it is the error message. */
  hint?: string
  /** Error state: the border and the hint turn `--danger`. */
  invalid?: boolean
}

/**
 * The design system's text field — `components/forms/Input` in the design repo.
 *
 * The visible field is the wrapper, not the `<input>`: the icon and the prefix
 * sit inside the same bordered box as the value, which is why the border, the
 * padding and the focus ring live on the wrapper and the input itself is
 * transparent and border-less. `focus-within` rather than `focus-visible` for
 * the same reason — the element that takes focus is not the element that draws
 * the ring.
 *
 * `hint` is wired to the input with `aria-describedby`, so the error reaches a
 * screen reader instead of only the eye; `invalid` sets `aria-invalid` rather
 * than only a colour, because hue alone never carries meaning here.
 */
export function Input({
  label,
  leadingIcon,
  prefix,
  hint,
  invalid = false,
  id,
  className,
  'aria-describedby': describedBy,
  ...rest
}: InputProps) {
  // `useId` so a caller that does not need to reference the field can omit
  // `id` and still get a working `<label for>` — two Inputs on one screen
  // sharing a hardcoded id is the defect this closes.
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`

  return (
    <div className="flex flex-col gap-2">
      {label ? (
        <label className="text-body font-medium text-foreground" htmlFor={inputId}>
          {label}
        </label>
      ) : null}

      <span
        className={cn(
          'flex items-center gap-2 rounded-md border bg-surface px-3 transition-colors duration-fast ease-settle focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring motion-reduce:transition-none',
          invalid ? 'border-danger' : 'border-input hover:border-border-strong',
        )}
      >
        {leadingIcon ? (
          <span
            aria-hidden
            className="flex size-icon-sm shrink-0 items-center justify-center text-foreground-muted"
          >
            {leadingIcon}
          </span>
        ) : null}

        {prefix ? <span className="numeric text-body text-foreground-muted">{prefix}</span> : null}

        {/* A finger gets 45px of it: the padding grows and the margin takes it back. */}
        <input
          id={inputId}
          className={cn(
            'min-w-0 flex-1 border-none bg-transparent py-2 text-body text-foreground outline-none pointer-coarse:-my-1 pointer-coarse:py-3',
            className,
          )}
          aria-invalid={invalid || undefined}
          // Merged, not overridden: a caller pointing at its own help text
          // must not silently disconnect the error from the field.
          aria-describedby={
            [describedBy, hint ? hintId : undefined].filter(Boolean).join(' ') || undefined
          }
          {...rest}
        />
      </span>

      {hint ? (
        <span
          id={hintId}
          role={invalid ? 'alert' : undefined}
          className={cn('text-body', invalid ? 'text-danger' : 'text-foreground-muted')}
        >
          {hint}
        </span>
      ) : null}
    </div>
  )
}
