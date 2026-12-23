import { useId, useMemo } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { categoryLabel, useDefaultCategoryLabels } from '@/components/categories/categoryLabels'
import { categoryTileStyle } from '@/components/categories/categoryTile'
import { groupCategoriesByType } from '@/domain/categories'
import type { Category, CategoryId, CategoryType } from '@/domain/entities'
import { resolveIcon } from '@/lib/resolve-icon'
import { cn } from '@/lib/utils'

type CategorySelectProps = {
  /** Already translated — rendered as a real label naming the trigger. */
  label: string
  categories: readonly Category[]
  /** `null` is "not chosen yet": the trigger shows the placeholder. */
  value: CategoryId | null
  onChange: (id: CategoryId) => void
  /**
   * Scope to one category type — the picker opened from one column's "+",
   * where only that column's categories make sense.
   */
  type?: CategoryType
  /** Shown while nothing is chosen. Defaults to the catalogue's "Choose a category". */
  placeholder?: string
  id?: string
  /** Error message. Present means invalid: the border goes `--danger` and the message is announced. */
  error?: string
}

type CategoryTileProps = {
  category: Category
}

/** The 28px tile the menu and the trigger draw: the category's icon on its own tint. */
function CategoryTile({ category }: CategoryTileProps) {
  const Icon = category.icon ? resolveIcon(category.icon) : undefined

  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-sm"
      style={categoryTileStyle(category.color)}
    >
      {Icon ? (
        <Icon aria-hidden className="size-icon-xs" style={{ color: category.color }} />
      ) : null}
    </span>
  )
}

/**
 * The category picker for an entry — `components/forms/CategorySelect` in the
 * design repo, drawn in `entrada.card.html`.
 *
 * A `Select` specialised for categories: every option carries its tile, and
 * the menu is grouped by category type, income · expense · savings, the axis
 * every category list groups on (`docs/glossary.md`). Choosing a category
 * implies its type; the user never picks the type separately.
 *
 * The design's second level — expense split into fixed, variable and card —
 * is not drawn, because it is not a property of a category: an expense is
 * fixed when a rule produced it and "card" when it is on a card (see
 * `CategoryType` in `domain/entities.ts`). A category has no such field to
 * group on.
 *
 * Built on Radix Select, so it is a real listbox: typeahead, arrow keys,
 * Escape, and the chosen option announced as selected.
 */
export function CategorySelect({
  label,
  categories,
  value,
  onChange,
  type,
  placeholder,
  id,
  error,
}: CategorySelectProps) {
  const t = useTranslations('categorySelect')
  const defaults = useDefaultCategoryLabels()
  const generatedId = useId()
  const triggerId = id ?? generatedId
  const errorId = `${triggerId}-error`

  const groupLabels: Record<CategoryType, string> = {
    income: t('groups.income'),
    expense: t('groups.expense'),
    savings: t('groups.savings'),
  }

  const groups = useMemo(() => groupCategoriesByType(categories, type), [categories, type])
  const selected = useMemo(
    () => categories.find((category) => category.id === value),
    [categories, value],
  )

  return (
    <div className="flex flex-col gap-2">
      <label className="text-body font-medium text-foreground" htmlFor={triggerId}>
        {label}
      </label>

      <SelectPrimitive.Root
        // A category another tab deleted reads as not chosen.
        value={selected?.id ?? ''}
        onValueChange={(next) => {
          if (next !== '') onChange(next as CategoryId)
        }}
      >
        <SelectPrimitive.Trigger
          id={triggerId}
          aria-invalid={error !== undefined || undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          className={cn(
            'relative flex touch-area items-center gap-2 rounded-md border bg-surface px-3 py-1.5 text-left transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
            error !== undefined ? 'border-danger' : 'border-input hover:border-border-strong',
          )}
        >
          {selected ? <CategoryTile category={selected} /> : null}
          <span
            className={cn(
              'min-w-0 flex-1 truncate py-0.5 text-body',
              selected ? 'text-foreground' : 'text-foreground-subtle',
            )}
          >
            <SelectPrimitive.Value placeholder={placeholder ?? t('placeholder')}>
              {selected ? categoryLabel(selected, defaults) : null}
            </SelectPrimitive.Value>
          </span>
          <SelectPrimitive.Icon asChild>
            <ChevronDown aria-hidden className="size-icon-sm shrink-0 text-foreground-muted" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={8}
            className="z-50 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-border bg-surface shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
          >
            <SelectPrimitive.Viewport className="p-1">
              {groups.map((group) => (
                <SelectPrimitive.Group key={group.type} className="pb-2 last:pb-0">
                  <SelectPrimitive.Label className="px-2 pt-2 pb-0.5 text-caption font-medium tracking-caps text-foreground-subtle uppercase">
                    {groupLabels[group.type]}
                  </SelectPrimitive.Label>
                  {group.categories.map((category) => (
                    <SelectPrimitive.Item
                      key={category.id}
                      value={category.id}
                      className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
                    >
                      <CategoryTile category={category} />
                      <SelectPrimitive.ItemText>
                        {categoryLabel(category, defaults)}
                      </SelectPrimitive.ItemText>
                      <SelectPrimitive.ItemIndicator className="ml-auto">
                        <Check aria-hidden className="size-icon-sm text-primary-text" />
                      </SelectPrimitive.ItemIndicator>
                    </SelectPrimitive.Item>
                  ))}
                </SelectPrimitive.Group>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>

      {error !== undefined ? (
        <span id={errorId} role="alert" className="text-body text-danger">
          {error}
        </span>
      ) : null}
    </div>
  )
}
