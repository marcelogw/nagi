import { ArrowDownUp, Check, ChevronDown, LayoutGrid, List } from 'lucide-react'
import { DropdownMenu as MenuPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { GOAL_SORTS, type GoalSort } from '@/domain/goal-list'
import { cn } from '@/lib/utils'
import { useGoalLabels } from './goalLabels'

export type GoalsView = 'cards' | 'list'

type GoalsToolbarProps = {
  count: number
  sort: GoalSort
  onSortChange: (sort: GoalSort) => void
  view: GoalsView
  onViewChange: (view: GoalsView) => void
}

/**
 * The line between the summary and the goals (`metas.card.html`): how many
 * the filter shows, the sort menu — its button naming the order in a word,
 * the menu in full — and cards or list.
 */
export function GoalsToolbar({ count, sort, onSortChange, view, onViewChange }: GoalsToolbarProps) {
  const t = useTranslations('goals')
  const labels = useGoalLabels()

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-body text-foreground-muted" data-testid="goals-count">
        {t('screen.count', { count })}
      </span>
      <div className="flex items-center gap-2.5">
        <MenuPrimitive.Root>
          <MenuPrimitive.Trigger
            aria-label={t('sort.label', { order: labels.sortShort[sort] })}
            data-testid="goals-sort"
            className="relative flex min-h-10 touch-area items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-body font-semibold text-foreground shadow-xs transition-colors duration-fast ease-settle hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
          >
            <ArrowDownUp aria-hidden className="size-icon-sm text-foreground-subtle" />
            {labels.sortShort[sort]}
            <ChevronDown aria-hidden className="size-icon-xs text-foreground-subtle" />
          </MenuPrimitive.Trigger>
          <MenuPrimitive.Portal>
            <MenuPrimitive.Content
              align="end"
              sideOffset={6}
              className="z-50 flex min-w-46 flex-col gap-px rounded-md border border-border-strong bg-surface p-1 shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
            >
              <MenuPrimitive.RadioGroup
                value={sort}
                onValueChange={(value) => onSortChange(value as GoalSort)}
              >
                {GOAL_SORTS.map((option) => (
                  <MenuPrimitive.RadioItem
                    key={option}
                    value={option}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body font-medium text-foreground outline-none select-none data-highlighted:bg-surface-muted state-checked:font-semibold state-checked:text-primary"
                  >
                    <span className="flex size-icon-sm shrink-0 items-center justify-center">
                      <MenuPrimitive.ItemIndicator>
                        <Check aria-hidden className="size-icon-sm" />
                      </MenuPrimitive.ItemIndicator>
                    </span>
                    {labels.sortMenu[option]}
                  </MenuPrimitive.RadioItem>
                ))}
              </MenuPrimitive.RadioGroup>
            </MenuPrimitive.Content>
          </MenuPrimitive.Portal>
        </MenuPrimitive.Root>

        <div
          role="group"
          aria-label={t('view.label')}
          className="flex gap-0.5 rounded-md bg-surface-muted p-1"
        >
          {(['cards', 'list'] as const).map((option) => {
            const Icon = option === 'cards' ? LayoutGrid : List
            const on = option === view
            return (
              <button
                key={option}
                type="button"
                aria-pressed={on}
                aria-label={labels.view[option]}
                data-testid={`goals-view-${option}`}
                onClick={() => onViewChange(option)}
                className={cn(
                  'relative flex size-8 touch-area items-center justify-center rounded-sm transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none pointer-coarse:size-10',
                  on
                    ? 'bg-surface text-foreground shadow-xs'
                    : 'text-foreground-muted hover:text-foreground',
                )}
              >
                <Icon aria-hidden className="size-icon-sm" />
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
