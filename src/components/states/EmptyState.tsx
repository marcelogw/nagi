import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type EmptyStateProps = {
  /** A Lucide icon sized `size-icon-xl` (24px), marked `aria-hidden`. */
  icon: ReactNode
  title: string
  /**
   * h3 inside a screen that already has its heading; h4 under a section that
   * has its own h3; h1 when the state is the whole page and nothing else names it.
   */
  headingLevel?: 'h1' | 'h3' | 'h4'
  message?: string
  /** One primary CTA. Secondary paths go as a text link below it, if at all. */
  action?: ReactNode
  /**
   * Coral is one of the accent's closed uses — warm and inviting, for an empty
   * collection. Never for an error: coral is never alarm.
   */
  accent?: 'neutral' | 'coral'
  /** Extra content under the action, such as a disclosure. */
  children?: ReactNode
  testId?: string
}

/**
 * EmptyState — `components/states/EmptyState.jsx` in the design system: a 24px
 * icon in a soft 48px tile, the water line under it, a short title, one
 * plain-language line and a single primary CTA.
 *
 * The water line is decorative, so it stays out of the accessibility tree.
 */
export function EmptyState({
  icon,
  title,
  message,
  action,
  headingLevel: Heading = 'h3',
  accent = 'neutral',
  children,
  testId,
}: EmptyStateProps) {
  return (
    <div
      className="mx-auto flex max-w-90 flex-col items-center gap-4 px-6 py-10 text-center"
      data-testid={testId}
    >
      <span
        className={cn(
          'flex size-12 flex-none items-center justify-center rounded-lg',
          accent === 'coral'
            ? 'bg-accent-coral-tint text-accent-coral-text'
            : 'bg-surface-muted text-foreground-muted',
        )}
      >
        {icon}
      </span>
      <span className="nagi-waterline w-26 flex-none" aria-hidden="true" />
      <div className="flex flex-col gap-1.5">
        <Heading className="font-heading text-subhead font-bold text-foreground">{title}</Heading>
        {message ? <p className="text-body text-pretty text-foreground-muted">{message}</p> : null}
      </div>
      {action}
      {children}
    </div>
  )
}
