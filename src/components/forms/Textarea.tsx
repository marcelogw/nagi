import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

type TextareaProps = Omit<ComponentPropsWithoutRef<'textarea'>, 'children'> & {
  /** Rendered as a real `<label for>`. */
  label: string
  /** Muted text after the label, inside it — "· opcional". */
  labelSuffix?: ReactNode
}

/**
 * A multi-line text field — the "Nota" box of the #147 Detalhes frame: the
 * `Input`'s border, radius and focus ring, at least 64px tall, growing with
 * the reader's resize.
 */
export function Textarea({ label, labelSuffix, id, className, ...rest }: TextareaProps) {
  const generatedId = useId()
  const fieldId = id ?? generatedId

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={fieldId}>
        {label}
        {labelSuffix ? (
          <span className="font-regular text-foreground-muted"> {labelSuffix}</span>
        ) : null}
      </label>
      <textarea
        id={fieldId}
        className={cn(
          'min-h-16 resize-y rounded-md border border-input bg-surface px-3 py-2.5 text-body text-foreground transition-colors duration-fast ease-settle outline-none placeholder:text-foreground-subtle hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
          className,
        )}
        {...rest}
      />
    </div>
  )
}
