import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useId, type ReactNode } from 'react'
import { SelectMenu, type SelectMenuOption } from '@/components/forms/SelectMenu'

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
  /** What the row is about right now. Without one its icon is drawn bare, with no tile. */
  description?: string
  /** The row's one control, on the trailing edge; under the text on a phone. */
  action: ReactNode
  /** Anything the row has to say under itself. */
  children?: ReactNode
}

/** An icon, what the row is about, and its control. */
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
          {description ? (
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-foreground-muted"
            >
              <Icon className="size-icon-md" />
            </span>
          ) : (
            <Icon aria-hidden className="size-icon-md shrink-0 text-foreground-subtle" />
          )}
          <div className="flex min-w-0 flex-col">
            <span className="text-body text-foreground">{title}</span>
            {description ? (
              <span className="text-caption text-foreground-muted">{description}</span>
            ) : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

type SettingsSelectRowProps = {
  icon: LucideIcon
  title: string
  value: string
  options: readonly SelectMenuOption[]
  onChange: (value: string) => void
  testId: string
}

/** A row that is one choice from a list: all of it is the trigger, and shows what is chosen. */
export function SettingsSelectRow({
  icon: Icon,
  title,
  value,
  options,
  onChange,
  testId,
}: SettingsSelectRowProps) {
  const titleId = useId()
  return (
    <SelectPrimitive.Root value={value} onValueChange={onChange}>
      <SelectPrimitive.Trigger
        aria-labelledby={titleId}
        className="flex w-full cursor-pointer items-center gap-3 p-4 text-left text-body transition-colors duration-fast ease-settle hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        data-testid={testId}
      >
        <Icon aria-hidden className="size-icon-md shrink-0 text-foreground-subtle" />
        <span id={titleId} className="flex-1 text-foreground">
          {title}
        </span>
        <span className="text-right font-medium text-foreground-muted">
          <SelectPrimitive.Value />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronRight aria-hidden className="size-icon-sm shrink-0 text-foreground-subtle" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectMenu options={options} />
    </SelectPrimitive.Root>
  )
}
