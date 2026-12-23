import { Ellipsis, Info, Repeat, SquarePen, Trash2, type LucideIcon } from 'lucide-react'
import { DropdownMenu as MenuPrimitive } from 'radix-ui'
import { useTranslations } from 'use-intl'
import { useRef, type ReactNode } from 'react'
import { MoneyText, type MoneyTone } from '@/components/data-display/MoneyText'
import type { Cents } from '@/domain/money'
import { cn } from '@/lib/utils'

type ListRowTone = 'neutral' | 'primary' | 'success' | 'coral'

type ListRowAction = 'info' | 'edit' | 'delete'

/**
 * The tile behind the row icon. Inside a `-tint` the icon takes that family's
 * `-text` token — the base colour is for fills, borders and the ring, and
 * splitting the two is how the same contrast defect shipped twice (design
 * system §4).
 */
const TILE: Record<ListRowTone, string> = {
  neutral: 'bg-surface-muted text-foreground-muted',
  primary: 'bg-primary-tint text-primary-text',
  success: 'bg-success-tint text-success-text',
  coral: 'bg-accent-coral-tint text-accent-coral-text',
}

const ICON: Record<ListRowAction, LucideIcon> = {
  info: Info,
  edit: SquarePen,
  delete: Trash2,
}

/**
 * One action button, per pointer. On a fine pointer it is the 32px hover
 * button; on a coarse one the 44px swipe target, filled edge to edge — info
 * neutral, edit primary, delete danger (`foundations/layout-row-actions.html`).
 * Delete is red on every screen, never coral: that is the point of the row
 * owning it.
 */
const ACTION: Record<ListRowAction, { hover: string; swipe: string }> = {
  info: {
    hover: 'pointer-fine:hover:bg-surface pointer-fine:hover:text-foreground',
    swipe: 'pointer-coarse:bg-surface-muted pointer-coarse:text-foreground',
  },
  edit: {
    hover: 'pointer-fine:hover:bg-surface pointer-fine:hover:text-primary',
    swipe: 'pointer-coarse:bg-primary pointer-coarse:text-primary-foreground',
  },
  delete: {
    hover: 'pointer-fine:hover:bg-danger-tint pointer-fine:hover:text-danger-text',
    swipe: 'pointer-coarse:bg-danger pointer-coarse:text-danger-foreground',
  },
}

/** The divider row's buttons sit on the card's own surface, outlined (the foundation's hover row). */
const OUTLINED: Record<ListRowAction, string> = {
  info: 'pointer-fine:hover:bg-surface-muted',
  edit: 'pointer-fine:hover:border-transparent pointer-fine:hover:bg-primary-tint pointer-fine:hover:text-primary-text',
  delete: 'pointer-fine:hover:border-transparent',
}

type ListRowProps = {
  /** A Lucide icon, drawn at `--icon-md` inside the tile. */
  icon: ReactNode
  /** Tile colour intent — echo the category's own colour family. */
  tone?: ListRowTone
  title: string
  /** What the actions are named after, when the title alone would repeat across rows. */
  actionName?: string
  /** The secondary line: date · category. */
  meta?: string
  /** Integer cents, like every amount that crosses a boundary here. */
  amount: Cents
  /** Always show the sign, so an income reads `+` rather than merely lacking a `−`. */
  signed?: boolean
  /**
   * The amount's colour, when it must not follow the sign — the Visão Mensal
   * draws income unsigned and still in the income colour, and Guardou in the
   * primary's. Defaults to income for a signed non-negative amount, the body
   * colour otherwise.
   */
  amountTone?: MoneyTone
  /**
   * The Visão Mensal treatment, for a long grouped list: block padding drops
   * to `--space-2`, the meta line to `--text-xs`, and the row is inset on all
   * sides so its rounded hover fill has room to sit. The default is the
   * divider treatment — roomier vertically, flush to its container — for a
   * handful of rows inside a `Card`.
   *
   * The two differ in rhythm and inset, never in proportion: the tile, the gap
   * and the title size are identical, so a row reads as the same row in both
   * (`docs/decisions.md`, "`ListRow` has a `dense` variant").
   */
  dense?: boolean
  /** Recurring entry — the `↻` marker, neutral by rule because it repeats across many rows. */
  recurring?: boolean
  /** Installment position, rendered as the neutral `3/12` chip. `number` is 1-based. */
  installment?: { number: number; total: number }
  /** Trailing info action — opens the entry's info panel. Omit to hide it. */
  onInfo?: () => void
  /** Trailing edit action. Omit to hide it. */
  onEdit?: () => void
  /** Trailing delete action — the caller confirms. Omit to hide it. */
  onDelete?: () => void
}

/**
 * A transaction row — icon tile, title, meta line, and the amount on the right
 * axis (`components/data-display/ListRow` in the design repo).
 *
 * **The trailing actions are handlers, never a slot.** The row owns the whole
 * presentation: the fixed order info → edit → delete, the danger tone on
 * delete, the reveal, and the accessible name built from `title`. A caller
 * supplies `onDelete`, never a delete button, and confirms it itself — delete
 * always confirms, and the row cannot know whether that is a dialog or an
 * undo (`docs/decisions.md`, "A row's trailing actions are handlers").
 *
 * **The reveal never moves the money axis.** One strip of buttons, three
 * presentations, chosen by the primary pointer:
 *
 * - *fine* — the strip overlays the trailing edge on hover and the amount
 *   fades under it, so the row is identical with and without it.
 * - *coarse* — there is no hover, so the row is a native scroll-snap
 *   container and the strip a real sibling scrolled out of view: a swipe pulls
 *   in 44px per action, 132px for three, the touch-target floor rather than a
 *   new number. The axis stays put until the user asks.
 * - *none* — neither hover nor swipe exists, so the strip gives way to the
 *   `…` overflow menu, the universal fallback.
 *
 * `:focus-within` as well as `:hover` — `opacity: 0` does not leave the tab
 * order, so without it the keyboard walks into invisible buttons and draws the
 * focus ring on nothing.
 */
export function ListRow({
  icon,
  tone = 'neutral',
  title,
  actionName = title,
  meta,
  amount,
  signed = false,
  amountTone,
  dense = false,
  recurring = false,
  installment,
  onInfo,
  onEdit,
  onDelete,
}: ListRowProps) {
  const t = useTranslations('listRow')
  const row = useRef<HTMLDivElement>(null)

  const handlers: Record<ListRowAction, (() => void) | undefined> = {
    info: onInfo,
    edit: onEdit,
    delete: onDelete,
  }
  const labels: Record<ListRowAction, string> = {
    info: t('info', { name: actionName }),
    edit: t('edit', { name: actionName }),
    delete: t('delete', { name: actionName }),
  }
  const menuLabels: Record<ListRowAction, string> = {
    info: t('menu.info'),
    edit: t('menu.edit'),
    delete: t('menu.delete'),
  }
  // The order is the design's, never the caller's.
  const actions = (['info', 'edit', 'delete'] as const).filter((action) => handlers[action])
  const hasActions = actions.length > 0

  /**
   * The swipe reveal is transient (`layout-row-actions.html`): once an action
   * runs, the row scrolls shut, so no row is left open behind the sheet or
   * the confirm it opened.
   */
  function run(action: ListRowAction) {
    handlers[action]?.()
    row.current?.scrollTo({ left: 0 })
  }

  return (
    <div
      ref={row}
      data-slot="list-row"
      className={cn(
        'group relative flex items-stretch transition-colors duration-fast ease-settle motion-reduce:transition-none',
        hasActions &&
          'pointer-coarse:snap-x pointer-coarse:snap-mandatory pointer-coarse:overflow-x-auto pointer-coarse:scrollbar-none',
        dense
          ? 'rounded-sm pointer-fine:hover:bg-surface-muted pointer-fine:focus-within:bg-surface-muted'
          : 'border-t border-border first:border-t-0',
      )}
    >
      <div
        className={cn(
          'flex min-w-full shrink-0 snap-start items-center gap-3',
          dense ? 'p-2' : 'py-3',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'flex size-icon-tile shrink-0 items-center justify-center rounded-sm',
            TILE[tone],
          )}
        >
          <span className="flex size-icon-md items-center justify-center">{icon}</span>
        </span>

        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-body font-medium text-foreground">{title}</span>

            {recurring ? (
              <>
                <Repeat aria-hidden className="size-icon-2xs shrink-0 text-foreground-subtle" />
                <span className="sr-only">{t('recurring')}</span>
              </>
            ) : null}

            {installment ? (
              <>
                <span
                  aria-hidden
                  className="numeric shrink-0 rounded-sm bg-surface-muted px-1 text-caption font-semibold text-foreground-muted"
                >
                  {installment.number}/{installment.total}
                </span>
                <span className="sr-only">
                  {t('installment', { number: installment.number, total: installment.total })}
                </span>
              </>
            ) : null}
          </span>

          {meta ? (
            <span
              className={cn('truncate text-foreground-muted', dense ? 'text-caption' : 'text-body')}
            >
              {meta}
            </span>
          ) : null}
        </span>

        <span
          className={cn(
            'shrink-0 text-body font-medium transition-opacity duration-base ease-settle motion-reduce:transition-none',
            hasActions &&
              'pointer-fine:group-focus-within:opacity-0 pointer-fine:group-hover:opacity-0',
          )}
        >
          <MoneyText
            value={amount}
            signed={signed}
            tone={amountTone ?? (amount >= 0 && signed ? 'income' : 'expense')}
          />
        </span>

        {hasActions ? (
          <MenuPrimitive.Root>
            <MenuPrimitive.Trigger
              aria-label={t('more', { name: actionName })}
              className="hidden size-touch shrink-0 items-center justify-center rounded-md text-foreground-muted transition-colors duration-fast ease-settle hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none pointer-none:flex"
            >
              <Ellipsis aria-hidden className="size-icon-sm" />
            </MenuPrimitive.Trigger>
            <MenuPrimitive.Portal>
              <MenuPrimitive.Content
                align="end"
                sideOffset={4}
                className="z-50 flex min-w-46 flex-col gap-px rounded-md border border-border-strong bg-surface p-1 shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
              >
                {actions.map((action) => {
                  const Icon = ICON[action]
                  return (
                    <MenuPrimitive.Item
                      key={action}
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body font-medium outline-none select-none',
                        action === 'delete'
                          ? 'text-danger-text data-highlighted:bg-danger-tint'
                          : 'text-foreground data-highlighted:bg-surface-muted',
                      )}
                      onSelect={handlers[action]}
                    >
                      <Icon aria-hidden className="size-icon-sm" />
                      {menuLabels[action]}
                    </MenuPrimitive.Item>
                  )
                })}
              </MenuPrimitive.Content>
            </MenuPrimitive.Portal>
          </MenuPrimitive.Root>
        ) : null}
      </div>

      {hasActions ? (
        <div
          data-slot="list-row-actions"
          className={cn(
            'flex shrink-0 snap-end items-center gap-1 transition duration-base ease-settle motion-reduce:transition-none',
            // Fine pointer: an overlay on the trailing edge, revealed by hover
            // or by focus, on the row's own background — sliding in 8px as
            // it fades, as the foundation draws it.
            'pointer-fine:pointer-events-none pointer-fine:absolute pointer-fine:inset-y-0 pointer-fine:translate-x-2 pointer-fine:opacity-0',
            'pointer-fine:group-focus-within:pointer-events-auto pointer-fine:group-focus-within:translate-x-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:pointer-events-auto pointer-fine:group-hover:translate-x-0 pointer-fine:group-hover:opacity-100',
            dense
              ? 'pointer-fine:right-2 pointer-fine:bg-surface-muted'
              : 'pointer-fine:right-0 pointer-fine:bg-surface',
            // Coarse pointer: the swiped-to sibling, solid and full height.
            'pointer-coarse:items-stretch pointer-coarse:gap-0',
            'pointer-none:hidden',
          )}
        >
          {/* The lead-in: whatever text runs under the strip fades out
              instead of being cut by a hard edge. */}
          <span
            aria-hidden
            className={cn(
              'absolute inset-y-0 right-full hidden w-8 bg-linear-to-r from-transparent pointer-fine:block',
              dense ? 'to-surface-muted' : 'to-surface',
            )}
          />
          {actions.map((action) => {
            const Icon = ICON[action]
            return (
              <button
                key={action}
                type="button"
                aria-label={labels[action]}
                className={cn(
                  'flex size-8 items-center justify-center rounded-sm text-foreground-muted transition-colors duration-fast ease-settle focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none',
                  ACTION[action].hover,
                  !dense && ['rounded-md border border-border bg-surface', OUTLINED[action]],
                  'pointer-coarse:h-auto pointer-coarse:w-touch pointer-coarse:rounded-none pointer-coarse:border-0',
                  ACTION[action].swipe,
                )}
                onClick={() => run(action)}
              >
                <Icon aria-hidden className="size-icon-sm pointer-coarse:size-icon-md" />
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
