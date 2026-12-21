import { Calendar, Check, Infinity as NoDeadline } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import type { Goal } from '@/domain/entities'
import type { GoalView } from '@/domain/goal-list'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { GoalActions, type GoalHandlers } from './GoalActions'
import { GoalOverdueNotice } from './GoalOverdueNotice'
import { GoalProgressBar } from './GoalProgressBar'
import { GoalTile } from './GoalTile'

type GoalRowProps = {
  goal: Goal
  view: GoalView
  handlers: GoalHandlers
}

/**
 * One goal in the list view (`metas.card.html`, `goalRow`): name and
 * deadline, saved of target with a one-word status, a thinner bar, the
 * percent on the right axis, and the actions — "Save" among them. Below
 * 960px the bar and amounts take their own line under the name: the
 * design's columns stack.
 */
export function GoalRow({ goal, view, handlers }: GoalRowProps) {
  const t = useTranslations('goals.card')
  const format = useFormatters()
  return (
    <div
      data-testid={`goal-row-${goal.id}`}
      data-status={view.status}
      className="group flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-lg border border-border bg-surface px-3.5 py-3 shadow-sm transition-colors duration-fast ease-settle hover:border-border-strong hover:bg-surface-muted motion-reduce:transition-none wide:flex-nowrap"
    >
      <GoalTile icon={goal.icon} done={view.reachedTarget} />

      <div className="flex min-w-0 flex-1 flex-col gap-0.5 wide:w-50 wide:flex-none">
        <span
          id={`goal-name-${goal.id}`}
          tabIndex={-1}
          className="truncate font-heading text-body font-bold text-foreground outline-none"
        >
          {goal.name}
        </span>
        <span className="flex items-center gap-1.5 text-caption text-foreground-subtle">
          {goal.deadline === undefined ? (
            <>
              <NoDeadline aria-hidden className="size-icon-2xs shrink-0" />
              {t('noDeadline')}
            </>
          ) : (
            <>
              <Calendar aria-hidden className="size-icon-2xs shrink-0" />
              {format.monthShort(goal.deadline)}
            </>
          )}
        </span>
      </div>

      <div className="order-last flex min-w-0 basis-full flex-col gap-1.5 wide:order-none wide:basis-auto wide:flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="numeric text-body text-foreground">
            <span
              className={cn(
                'font-semibold',
                view.reachedTarget ? 'text-accent-coral-text' : 'text-primary',
              )}
            >
              {format.currency(view.saved)}
            </span>{' '}
            <span className="text-foreground-subtle">
              {t('ofTarget', { target: format.currency(goal.targetAmount) })}
            </span>
          </span>
          <RowStatus goal={goal} view={view} />
        </div>
        <GoalProgressBar
          size="row"
          reached={view.reachedTarget}
          label={t('progressLabel', { name: goal.name })}
          percent={view.percent}
          share={view.share}
          forecastShare={view.done ? undefined : view.forecastShare}
        />
      </div>

      <span
        className={cn(
          'numeric w-11 shrink-0 text-right text-body font-bold',
          view.reachedTarget ? 'text-accent-coral-text' : 'text-primary',
        )}
      >
        {format.percent(view.percent)}
      </span>

      <GoalActions
        name={goal.name}
        goalId={goal.id}
        handlers={handlers}
        withContribute={!view.done}
      />
    </div>
  )
}

/** The one-word status beside the amounts. Overdue is the same notice the card shows, as a bare badge. */
function RowStatus({ goal, view }: { goal: Goal; view: GoalView }) {
  const t = useTranslations('goals.status')
  const format = useFormatters()

  if (view.done) {
    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 text-caption font-semibold',
          view.reachedTarget ? 'text-accent-coral-text' : 'text-foreground-muted',
        )}
      >
        <Check aria-hidden className="size-icon-2xs" />
        {view.status === 'completed' ? t('completedShort') : t('reachedShort')}
      </span>
    )
  }
  if (view.status === 'overdue' && goal.deadline !== undefined) {
    return <GoalOverdueNotice deadline={goal.deadline} />
  }
  if (view.status === 'on-track') {
    return <span className="text-caption text-success-text">{t('onTrackShort')}</span>
  }
  return (
    <span className="text-caption text-foreground-subtle">
      {t.rich('remainingShort', {
        amount: format.currency(view.remaining),
        muted: (chunks: ReactNode) => (
          <span className="numeric text-foreground-muted">{chunks}</span>
        ),
      })}
    </span>
  )
}
