import { X } from 'lucide-react'
import { useTranslations } from 'use-intl'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type BadgeVariant = 'neutral' | 'primary' | 'success' | 'warning' | 'danger'

/**
 * Solid is emphasis, tint is the calmer in-context label.
 *
 * `warning` is the same in both on purpose: amber has no `--warning-tint`,
 * and inventing one would be a token decision made inside a component. Its
 * pair already reads calm rather than alarming, which is what the tint would
 * have been for.
 *
 * Inside a tint, the content takes that family's `-text` token — the base
 * colour is for fills, borders and the ring. Splitting the two is how the
 * same contrast defect shipped twice (see the design system, §4).
 */
const SOLID: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-muted text-foreground-muted',
  primary: 'bg-primary text-primary-foreground',
  success: 'bg-success text-success-foreground',
  warning: 'bg-warning text-warning-foreground',
  danger: 'bg-danger text-danger-foreground',
}

const TINTED: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-muted text-foreground-muted',
  primary: 'bg-primary-tint text-primary-text',
  success: 'bg-success-tint text-success-text',
  warning: 'bg-warning text-warning-foreground',
  danger: 'bg-danger-tint text-danger-text',
}

type BadgeProps = {
  variant?: BadgeVariant
  /** Soft tinted background instead of a solid fill. */
  tint?: boolean
  /** A Lucide icon, drawn at `--icon-xs` before the label. */
  leftIcon?: ReactNode
  /**
   * The label, one or two words. Narrower than the design's `ReactNode`
   * deliberately: `onRemove` labels its button from this text, and a node
   * cannot be read out.
   */
  children: string
  /**
   * Turns the pill into a removable chip. Supply the handler, never your own
   * `x` — the badge owns the glyph, its position and its hit area, which is
   * how one remove control stays identical across every screen that has one.
   *
   * Removing is not deleting: it detaches a tag from one entry and leaves the
   * tag itself alone, so this control is neutral and confirms nothing.
   */
  onRemove?: () => void
}

/**
 * A small status or label pill — `components/data-display/Badge` in the design
 * repo.
 *
 * The remove button's hit area reaches the system's 44px touch floor through
 * an absolutely positioned overlay rather than by sizing the chip: a row of
 * six 44px tags would shout, and the chip has to stay quiet. The overlay is
 * anchored to the chip's own right edge and never wider than the chip, so it
 * grows back over this chip's label, never sideways into the next chip — a
 * tap meant for a neighbour must not remove this one. Vertically it reaches
 * the floor, about 9px past a chip's top and bottom, so a layout that wraps
 * chips keeps its rows `gap-5` apart — closer, and a tap under one row would
 * land on the next row's remove target. Over a chip narrower than 44px the
 * whole chip is the target; a chip has no other action, so nothing is lost.
 */
export function Badge({
  variant = 'neutral',
  tint = false,
  leftIcon,
  children,
  onRemove,
}: BadgeProps) {
  const t = useTranslations('badge')

  return (
    <span
      className={cn(
        'relative inline-flex items-center gap-1 rounded-full px-2 py-1 text-body leading-tight font-semibold',
        (tint ? TINTED : SOLID)[variant],
      )}
    >
      {leftIcon ? (
        <span aria-hidden className="flex size-icon-xs shrink-0 items-center justify-center">
          {leftIcon}
        </span>
      ) : null}

      {children}

      {onRemove ? (
        <button
          type="button"
          aria-label={t('remove', { label: children })}
          className="inline-flex size-icon-xs shrink-0 cursor-pointer items-center justify-center opacity-70 transition-opacity duration-fast ease-settle hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring motion-reduce:transition-none"
          onClick={onRemove}
        >
          <X aria-hidden className="size-icon-xs" />
          {/* The touch floor, drawn over the chip instead of inside it. */}
          <span
            data-testid="badge-remove-target"
            className="absolute top-1/2 right-0 size-touch max-w-full -translate-y-1/2"
          />
        </button>
      ) : null}
    </span>
  )
}
