import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import type { Cents } from '@/domain/money'
import { cn } from '@/lib/utils'

type CategoryGroupCardProps = {
  /** The category's icon, `size-icon-sm`, or nothing for a category without one. */
  icon: ReactNode
  label: string
  count: number
  total: Cents
  /** The group's rows — dense `ListRow`s. */
  children: ReactNode
  /** Whether the group starts expanded; the anchor opens every group but Cartão / Parcelas. */
  defaultOpen?: boolean
  'data-testid'?: string
}

/**
 * One category of a monthly view column, as the anchor draws it
 * (`ui-kit/visao-mensal.card.html`): a card whose head — chevron, category
 * icon, name, `(count)` and the group's total — collapses and expands the
 * rows under it.
 *
 * The body animates `grid-template-rows` 1fr ↔ 0fr over a wrapper with
 * `overflow: hidden; min-height: 0`, and the chevron turns 0° ↔ −90°, as the
 * design system's motion table prescribes — never a bare `display: none`.
 * A collapsed body is `inert`, so its rows leave the tab order with it.
 *
 * A long group scrolls inside itself past 224px, the anchor's dense state,
 * so one busy category cannot push the rest of the column off screen. The
 * anchor's "Ver todos os N →" under that list is not built: nothing defines
 * what it opens.
 */
export function CategoryGroupCard({
  icon,
  label,
  count,
  total,
  children,
  defaultOpen = true,
  'data-testid': testId,
}: CategoryGroupCardProps) {
  const t = useTranslations('monthlyView')
  const [open, setOpen] = useState(defaultOpen)
  const bodyId = useId()

  return (
    <section
      className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm"
      data-testid={testId}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex w-full items-center gap-2 px-4 py-3 text-left transition-colors duration-fast ease-settle hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDown
          aria-hidden
          className={cn(
            'size-icon-sm shrink-0 text-foreground-subtle transition-transform duration-base ease-settle motion-reduce:transition-none',
            !open && '-rotate-90',
          )}
        />
        <span aria-hidden className="flex size-icon-sm shrink-0 text-foreground-muted">
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate font-heading text-body font-bold text-foreground">
          {label}
        </span>
        <span className="numeric shrink-0 text-caption text-foreground-subtle">
          {t('groupCount', { count })}
        </span>
        <span className="shrink-0 text-body font-semibold text-foreground">
          <MoneyText value={total} />
        </span>
      </button>

      <div
        id={bodyId}
        inert={!open}
        className={cn(
          'grid transition-all duration-base ease-settle motion-reduce:transition-none',
          open ? 'grid-rows-(--rows-expanded)' : 'grid-rows-(--rows-collapsed)',
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="max-h-56 overflow-y-auto border-t border-border px-2 pt-1 pb-2">
            {children}
          </div>
        </div>
      </div>
    </section>
  )
}
