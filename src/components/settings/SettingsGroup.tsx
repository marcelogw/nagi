import type { LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'

type SettingsGroupProps = {
  title: string
  /** `SettingsRow`s, separated by a hairline. */
  children: ReactNode
}

/** A titled card of rows — `perfil.card.html` 1a, "Lista calma". */
export function SettingsGroup({ title, children }: SettingsGroupProps) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2">
      <h3
        id={titleId}
        className="px-0.5 text-caption font-semibold tracking-caps text-foreground-subtle uppercase"
      >
        {title}
      </h3>
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-xs">
        {children}
      </div>
    </section>
  )
}

type SettingsRowProps = {
  icon: LucideIcon
  title: string
  description: string
  /** The row's one control, on the trailing edge; under the text on a phone. */
  action: ReactNode
  /** Anything the row has to say under itself. */
  children?: ReactNode
}

/** An icon tile, what the row is about, and its control. */
export function SettingsRow({
  icon: Icon,
  title,
  description,
  action,
  children,
}: SettingsRowProps) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-col gap-3 wide:flex-row wide:items-center wide:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-foreground-muted"
          >
            <Icon className="size-icon-md" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="text-body text-foreground">{title}</span>
            <span className="text-caption text-foreground-muted">{description}</span>
          </div>
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}
