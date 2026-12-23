import { ChevronRight, type LucideIcon } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useId, type ReactNode, type Ref } from 'react'
import { SelectMenu, type SelectMenuOption } from '@/components/forms/SelectMenu'
import { cn } from '@/lib/utils'

type SettingsGroupProps = {
  title: string
  /** Red title and outline, around actions that delete. */
  danger?: boolean
  /** Lets a dialog that closes put the focus here, when what opened it is gone or disabled. */
  ref?: Ref<HTMLElement>
  /** `SettingsRow`s, separated by a hairline. */
  children: ReactNode
}

/** A titled card of rows — `perfil.card.html` 1a, "Lista calma". */
export function SettingsGroup({ title, danger = false, ref, children }: SettingsGroupProps) {
  const titleId = useId()
  return (
    <section
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      aria-labelledby={titleId}
      className="flex flex-col gap-2 outline-none"
    >
      <h3
        id={titleId}
        className={cn(
          'px-0.5 text-caption font-semibold tracking-caps uppercase',
          danger ? 'text-danger-text' : 'text-foreground-subtle',
        )}
      >
        {title}
      </h3>
      <div
        className={cn(
          'divide-y divide-border overflow-hidden rounded-lg border bg-surface shadow-xs',
          danger ? 'border-danger-border' : 'border-border',
        )}
      >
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

/** A row that is a control from edge to edge. */
const PRESSABLE_ROW =
  'flex w-full cursor-pointer items-center gap-3 p-4 text-left text-body transition-colors duration-fast ease-settle hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none'

type RowLabelProps = {
  icon: LucideIcon
  title: string
  titleId?: string
  description?: string | undefined
  descriptionId?: string
  danger?: boolean
}

function RowLabel({
  icon: Icon,
  title,
  titleId,
  description,
  descriptionId,
  danger = false,
}: RowLabelProps) {
  return (
    <>
      <Icon
        aria-hidden
        className={cn('size-icon-md shrink-0', danger ? 'text-danger' : 'text-foreground-subtle')}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span id={titleId} className="text-foreground">
          {title}
        </span>
        {description ? (
          <span id={descriptionId} className="text-caption text-pretty text-foreground-muted">
            {description}
          </span>
        ) : null}
      </span>
    </>
  )
}

const ROW_CHEVRON = 'size-icon-sm shrink-0 text-foreground-subtle'

type SettingsSelectRowProps = {
  icon: LucideIcon
  title: string
  description?: string
  /** What is chosen, shown on the trailing edge. Empty for a row that only asks which. */
  value: string
  options: readonly SelectMenuOption[]
  onChange: (value: string) => void
  danger?: boolean
  disabled?: boolean
  ref?: Ref<HTMLButtonElement>
  testId: string
}

/** A row that is one choice from a list: all of it is the trigger, and shows what is chosen. */
export function SettingsSelectRow({
  icon,
  title,
  description,
  value,
  options,
  onChange,
  danger,
  disabled,
  ref,
  testId,
}: SettingsSelectRowProps) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <SelectPrimitive.Root value={value} onValueChange={onChange} disabled={disabled}>
      <SelectPrimitive.Trigger
        ref={ref}
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={PRESSABLE_ROW}
        data-testid={testId}
      >
        <RowLabel {...{ icon, title, titleId, description, descriptionId, danger }} />
        <span className="text-right font-medium text-foreground-muted">
          <SelectPrimitive.Value />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronRight aria-hidden className={ROW_CHEVRON} />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectMenu options={options} />
    </SelectPrimitive.Root>
  )
}

type SettingsActionRowProps = {
  icon: LucideIcon
  title: string
  description: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  ref?: Ref<HTMLButtonElement>
  testId: string
}

/** A row that is one button: all of it is pressed. */
export function SettingsActionRow({
  icon,
  title,
  description,
  onClick,
  danger,
  disabled,
  ref,
  testId,
}: SettingsActionRowProps) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <button
      type="button"
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={PRESSABLE_ROW}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
    >
      <RowLabel {...{ icon, title, titleId, description, descriptionId, danger }} />
      <ChevronRight aria-hidden className={ROW_CHEVRON} />
    </button>
  )
}
