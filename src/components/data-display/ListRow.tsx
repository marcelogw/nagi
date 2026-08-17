import { Info, Repeat, SquarePen, Trash2 } from 'lucide-react'
import { useTranslations } from 'use-intl'
import type { ReactNode } from 'react'
import { MoneyText } from '@/components/data-display/MoneyText'
import { Button } from '@/components/ui/button'
import type { Cents } from '@/domain/money'
import { cn } from '@/lib/utils'

type ListRowTone = 'neutral' | 'primary' | 'success' | 'coral'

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

type ListRowProps = {
  /** A Lucide icon, drawn at `--icon-md` inside the tile. */
  icon: ReactNode
  /** Tile colour intent — echo the category's own colour family. */
  tone?: ListRowTone
  title: string
  /** The secondary line: date · category. */
  meta?: string
  /** Integer cents, like every amount that crosses a boundary here. */
  amount: Cents
  /** Always show the sign, so an income reads `+` rather than merely lacking a `−`. */
  signed?: boolean
  /**
   * The Visão Mensal treatment, for a long grouped list: block padding drops
   * to `--space-2`, the meta line to `--text-xs`, and the row is inset on all
   * sides so its rounded hover fill has room to sit. The default is the
   * divider treatment — roomier vertically, flush to its container — for a
   * handful of rows inside a `Card`.
   *
   * The two differ in rhythm and inset, never in proportion: the tile, the gap
   * and the title size are identical, so a row reads as the same row in both
   * (`docs/decisions.md`, 2026-08-16).
   */
  dense?: boolean
  /** Recurring entry — the `↻` marker, neutral by rule because it repeats across many rows. */
  recurring?: boolean
  /** Installment position, rendered as the neutral `3/12` chip. */
  installment?: { number: number; total: number }
  /** Trailing info action — opens the entry's info panel. Omit to hide it. */
  onInfo?: () => void
  /** Trailing edit action. Omit to hide it. */
  onEdit?: () => void
  /** Trailing delete action. Omit to hide it. */
  onDelete?: () => void
}

/**
 * A transaction row — icon tile, title, meta line, and the amount on the right
 * axis (`components/data-display/ListRow` in the design repo).
 *
 * **The trailing actions are handlers, never a slot.** The row owns the whole
 * presentation: the fixed order info → edit → delete, the danger tone on
 * delete, the reveal on hover, the swipe on touch and the label built from
 * `title`. A caller supplies `onDelete`; it never supplies a delete button.
 * Delete was already coral on four cards once and had to be corrected
 * repo-wide — a slot is how that comes back one screen at a time
 * (`docs/decisions.md`). The set is closed at three, and matches the Cartões
 * card head exactly.
 *
 * **The reveal never moves the money axis.** On a fine pointer the actions
 * overlay the trailing edge and the amount fades under them, so the row is
 * identical with and without them. On a coarse pointer there is no hover, so
 * the same three ride a swipe at 44px each (132px total — the Cartões width,
 * arrived at from the touch floor rather than from a new number): the strip is
 * a real flex sibling scrolled out of view, which keeps the axis intact until
 * the user asks for it. Permanently visible actions displace the axis always,
 * which is the rule these actions exist under.
 *
 * `:focus-within` and not only `:hover` — `opacity: 0` does not leave the tab
 * order, so without it the keyboard walks into invisible buttons and draws the
 * focus ring on nothing.
 */
export function ListRow({
  icon,
  tone = 'neutral',
  title,
  meta,
  amount,
  signed = false,
  dense = false,
  recurring = false,
  installment,
  onInfo,
  onEdit,
  onDelete,
}: ListRowProps) {
  const t = useTranslations('listRow')

  const actions = [
    onInfo && {
      key: 'info',
      icon: <Info aria-hidden className="size-icon-sm" />,
      label: t('info', { name: title }),
      onClick: onInfo,
      // Info is the neutral one of the three: it opens a panel, it changes nothing.
      className:
        'hover:bg-surface-muted hover:text-foreground pointer-coarse:bg-surface-muted pointer-coarse:text-foreground',
    },
    onEdit && {
      key: 'edit',
      icon: <SquarePen aria-hidden className="size-icon-sm" />,
      label: t('edit', { name: title }),
      onClick: onEdit,
      className:
        'hover:border-transparent hover:bg-primary-tint hover:text-primary-text pointer-coarse:bg-primary pointer-coarse:text-primary-foreground',
    },
    onDelete && {
      key: 'delete',
      icon: <Trash2 aria-hidden className="size-icon-sm" />,
      label: t('delete', { name: title }),
      onClick: onDelete,
      // Red, never coral, on every screen — that is the point of owning it here.
      className:
        'hover:border-transparent hover:bg-danger-tint hover:text-danger-text pointer-coarse:bg-danger pointer-coarse:text-danger-foreground',
    },
  ].filter((action) => action !== undefined)

  return (
    <div
      className={cn(
        'group relative flex items-center transition-colors duration-fast ease-settle motion-reduce:transition-none',
        // The swipe, native: on a coarse pointer the row is a snapping scroller
        // whose second child is the action strip. No gesture library, and the
        // strip is simply off-screen until it is pulled in.
        actions.length > 0 && 'pointer-coarse:snap-x pointer-coarse:snap-mandatory pointer-coarse:overflow-x-auto',
        dense
          ? 'rounded-sm p-2 hover:bg-surface-muted'
          : 'border-t border-border py-3 first:border-t-0',
      )}
    >
      <span className="flex min-w-full shrink-0 snap-start items-center gap-3">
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
              <span className="numeric shrink-0 rounded-sm bg-surface-muted px-1 text-caption font-semibold text-foreground-muted">
                {t('installment', { number: installment.number, total: installment.total })}
              </span>
            ) : null}
          </span>

          {meta ? (
            <span
              className={cn(
                'truncate text-foreground-muted',
                dense ? 'text-caption' : 'text-body',
              )}
            >
              {meta}
            </span>
          ) : null}
        </span>

        <span
          className={cn(
            'shrink-0 text-body transition-opacity duration-fast ease-settle motion-reduce:transition-none',
            actions.length > 0 && 'group-hover:opacity-0 group-focus-within:opacity-0',
          )}
        >
          <MoneyText
            value={amount}
            signed={signed}
            tone={amount >= 0 && signed ? 'income' : 'expense'}
          />
        </span>
      </span>

      {actions.length > 0 ? (
        <span
          className={cn(
            'absolute inset-y-0 right-0 flex shrink-0 snap-start items-center gap-1 opacity-0 transition-opacity duration-fast ease-settle',
            'pointer-events-none group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100',
            // On touch the strip stops overlaying and becomes the swiped-to
            // sibling: solid, edge to edge, 44px per target.
            'pointer-coarse:static pointer-coarse:gap-0 pointer-coarse:opacity-100 pointer-coarse:pointer-events-auto',
            'motion-reduce:transition-none',
          )}
        >
          {actions.map((action) => (
            <Button
              key={action.key}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={action.label}
              className={cn(
                'border border-border bg-surface text-foreground-muted pointer-coarse:size-11 pointer-coarse:rounded-none pointer-coarse:border-0',
                action.className,
              )}
              onClick={action.onClick}
            >
              {action.icon}
            </Button>
          ))}
        </span>
      ) : null}
    </div>
  )
}
