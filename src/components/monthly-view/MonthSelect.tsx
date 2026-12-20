import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { diffMonths, type Month } from '@/domain/month'
import { useFormatters } from '@/i18n/formatters'

type MonthSelectProps = {
  /** The month on screen. */
  month: Month
  /** What can be chosen, in order — `selectableMonths`. */
  months: readonly Month[]
  onChange: (month: Month) => void
  /** Prefixes the selector's and its trigger's test ids — one per layout. */
  testId?: string
}

/**
 * The monthly view's month selector, as the design draws it at each
 * breakpoint: from 960px up the anchor's "📅 Julho ▾" button beside "New
 * entry" (`ui-kit/visao-mensal.card.html`), below it `responsivo.card.html`'s
 * "‹ Julho ›", whose arrows step one month. Both show the month without its
 * year (`readme.md`, AppHeader).
 *
 * The open state is a Radix Select — the same listbox, and the same menu
 * styling, as `CategorySelect` — listing `months`, so typeahead, arrow keys
 * and Escape come with it (`docs/decisions.md`, "The monthly view's open gaps
 * are built from existing components").
 */
export function MonthSelect({
  month,
  months,
  onChange,
  testId = 'month-select',
}: MonthSelectProps) {
  const t = useTranslations('monthlyView.monthSelect')
  const format = useFormatters()
  const name = (value: Month) => format.monthName(value, { sentenceStart: true })
  // The nearest month on either side, not the list's neighbours of `month`:
  // a horizon lowered while the screen is open can leave `month` out of
  // `months`, and within the same year the arrows still lead back into it.
  // A horizon lowered into an earlier year empties `months` — both arrows
  // stay disabled then, as before.
  const previous = months.findLast((candidate) => diffMonths(candidate, month) > 0)
  const next = months.find((candidate) => diffMonths(month, candidate) > 0)

  return (
    <div
      className="flex items-center rounded-md border border-border bg-surface wide:border-0 wide:bg-transparent"
      data-testid={testId}
    >
      <StepButton label={t('previous')} target={previous} onChange={onChange}>
        <ChevronLeft aria-hidden className="size-icon-sm" />
      </StepButton>

      <SelectPrimitive.Root value={month} onValueChange={(value) => onChange(value as Month)}>
        <SelectPrimitive.Trigger
          aria-label={t('label')}
          data-testid={`${testId}-trigger`}
          className="flex min-h-11 items-center gap-2 rounded-md px-1 transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none wide:min-h-0 wide:border wide:border-border-strong wide:bg-surface wide:px-3 wide:py-2 wide:shadow-xs wide:hover:bg-surface-muted"
        >
          <Calendar aria-hidden className="hidden size-icon-sm text-foreground-subtle wide:block" />
          <span className="font-heading text-body font-bold text-foreground">
            <SelectPrimitive.Value>{name(month)}</SelectPrimitive.Value>
          </span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown
              aria-hidden
              className="hidden size-icon-sm text-foreground-subtle wide:block"
            />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={8}
            align="end"
            className="z-50 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-border bg-surface shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
          >
            <SelectPrimitive.Viewport className="p-1">
              {months.map((value) => (
                <SelectPrimitive.Item
                  key={value}
                  value={value}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                >
                  <SelectPrimitive.ItemText>{name(value)}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="ml-auto">
                    <Check aria-hidden className="size-icon-sm text-primary-text" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>

      <StepButton label={t('next')} target={next} onChange={onChange}>
        <ChevronRight aria-hidden className="size-icon-sm" />
      </StepButton>
    </div>
  )
}

type StepButtonProps = {
  label: string
  /** The month one step away, or nothing at either end of the list. */
  target: Month | undefined
  onChange: (month: Month) => void
  children: ReactNode
}

/** One of the narrow layout's arrows — a 44px target, gone from 960px up. */
function StepButton({ label, target, onChange, children }: StepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={target === undefined}
      className="flex size-11 items-center justify-center rounded-md text-foreground-subtle transition-colors duration-fast ease-settle hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none wide:hidden"
      onClick={() => {
        if (target !== undefined) onChange(target)
      }}
    >
      {children}
    </button>
  )
}
