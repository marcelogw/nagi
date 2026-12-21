import { Gauge, TrendingUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import type { Goal } from '@/domain/entities'
import type { GoalView } from '@/domain/goal-list'
import { useFormatters } from '@/i18n/formatters'
import { GoalOverdueNotice } from './GoalOverdueNotice'

type GoalStatusLineProps = {
  goal: Goal
  view: GoalView
  onComplete?: () => void
  onChangeDeadline?: () => void
}

/**
 * The card's last line before its actions, for a goal not yet done
 * (`metas.card.html`): no deadline, on track, or how much a month gets
 * there. Past the deadline it is the overdue notice instead.
 */
export function GoalStatusLine({ goal, view, onComplete, onChangeDeadline }: GoalStatusLineProps) {
  const t = useTranslations('goals.status')
  const format = useFormatters()

  if (view.status === 'overdue' && goal.deadline !== undefined) {
    return (
      <GoalOverdueNotice
        deadline={goal.deadline}
        onComplete={onComplete}
        onChangeDeadline={onChangeDeadline}
      />
    )
  }

  if (goal.deadline === undefined) {
    return (
      <p className="flex items-center gap-2 text-body text-foreground-muted">
        <Gauge aria-hidden className="size-icon-sm shrink-0" />
        {t('noDeadline')}
      </p>
    )
  }

  if (view.status === 'on-track') {
    return (
      <p className="flex items-center gap-2 text-body text-success-text">
        <TrendingUp aria-hidden className="size-icon-sm shrink-0" />
        {t('onTrack')}
      </p>
    )
  }

  // Behind with a deadline always has a need; the guard only narrows the types.
  if (view.monthlyNeed === null || view.monthsLeft === null) return null

  return (
    <p className="flex items-center gap-2 text-body text-foreground-muted">
      <Gauge aria-hidden className="size-icon-sm shrink-0" />
      <span>
        {t.rich('behind', {
          count: view.monthsLeft,
          amount: format.currency(view.monthlyNeed),
          strong: (chunks: ReactNode) => (
            <span className="numeric font-semibold text-foreground">{chunks}</span>
          ),
        })}
      </span>
    </p>
  )
}
