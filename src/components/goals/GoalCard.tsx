import { ArrowUp, Calendar, Check, Flag, History, Infinity as NoDeadline, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import { Button } from '@/components/ui/button'
import type { Goal } from '@/domain/entities'
import type { GoalView } from '@/domain/goal-list'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { GoalActions, type GoalHandlers } from './GoalActions'
import { GoalProgressBar } from './GoalProgressBar'
import { GoalStatusLine } from './GoalStatusLine'
import { GoalTile } from './GoalTile'

type GoalCardProps = {
  goal: Goal
  view: GoalView
  handlers: GoalHandlers
}

/**
 * One goal in the cards view (`metas.card.html`, `goalCard`): what is saved
 * against the target, the bar with its forecast band, the forecast and how it
 * is going, and "Save". A goal that reached its target trades the band and
 * the status for the coral goal-reached seal (coral use #2). One marked done
 * short of its target keeps its real bar and gets a neutral note instead —
 * the design draws no such goal, see docs/decisions.md, "An overdue goal reads
 * as a warning badge".
 */
export function GoalCard({ goal, view, handlers }: GoalCardProps) {
  const t = useTranslations('goals.card')
  const format = useFormatters()
  const muted = (chunks: ReactNode) => (
    <span className="numeric font-medium text-foreground-muted">{chunks}</span>
  )

  return (
    <section
      aria-labelledby={`goal-name-${goal.id}`}
      data-testid={`goal-card-${goal.id}`}
      data-status={view.status}
      className="group flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 shadow-sm transition duration-base ease-settle hover:border-border-strong hover:shadow-md motion-reduce:transition-none"
    >
      <div className="flex items-start gap-3">
        <GoalTile icon={goal.icon} done={view.reachedTarget} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3
            id={`goal-name-${goal.id}`}
            tabIndex={-1}
            className="truncate font-heading text-subhead font-bold text-foreground outline-none"
          >
            {goal.name}
          </h3>
          <span className="flex items-center gap-1.5 text-caption text-foreground-subtle">
            {goal.deadline === undefined ? (
              <>
                <NoDeadline aria-hidden className="size-icon-2xs shrink-0" />
                {t('noDeadline')}
              </>
            ) : (
              <>
                <Calendar aria-hidden className="size-icon-2xs shrink-0" />
                {t('deadline', { month: format.month(goal.deadline) })}
              </>
            )}
          </span>
        </div>
        <GoalActions name={goal.name} goalId={goal.id} handlers={handlers} />
      </div>

      <div className="flex items-baseline justify-between gap-3">
        {/* The target drops under the saved amount when a long figure leaves no room beside it. */}
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span
            className={cn(
              'font-heading text-title leading-none font-extrabold',
              view.reachedTarget ? 'text-accent-coral' : 'text-primary',
            )}
          >
            <MoneyText value={view.saved} />
          </span>
          <span className="numeric text-body whitespace-nowrap text-foreground-muted">
            {t('ofTarget', { target: format.currency(goal.targetAmount) })}
          </span>
        </div>
        <span
          className={cn(
            'numeric shrink-0 text-body font-bold',
            view.reachedTarget ? 'text-accent-coral-text' : 'text-primary',
          )}
        >
          {format.percent(view.percent)}
        </span>
      </div>

      {view.done && !view.reachedTarget ? (
        <>
          <GoalProgressBar
            size="card"
            label={t('progressLabel', { name: goal.name })}
            percent={view.percent}
            share={view.share}
          />
          <div className="flex items-center gap-2 rounded-sm border border-border bg-surface-muted px-3 py-2">
            <Check aria-hidden className="size-icon-sm shrink-0 text-foreground-muted" />
            <span className="flex-1 text-body font-semibold text-foreground">
              {t('completedShort')}
            </span>
          </div>
        </>
      ) : view.done ? (
        <>
          <GoalProgressBar size="card" reached label={t('reachedLabel')} percent={100} share={1} />
          <div className="flex items-center gap-2 rounded-sm border border-accent-coral/40 bg-accent-coral-tint px-3 py-2">
            <Flag aria-hidden className="size-icon-sm shrink-0 text-accent-coral-text" />
            <span className="flex-1 text-body font-semibold text-foreground">{t('reached')}</span>
            {goal.deadline !== undefined ? (
              <span className="text-caption text-foreground-muted">
                {format.monthShort(goal.deadline)}
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <GoalProgressBar
            size="card"
            label={t('progressLabel', { name: goal.name })}
            percent={view.percent}
            share={view.share}
            forecastShare={view.forecastShare}
            valueText={t('progressValue', {
              saved: format.percent(view.percent),
              forecast: format.percent(view.forecastPercent),
            })}
          />
          <div className="flex flex-col gap-2">
            <p className="flex flex-wrap items-center gap-1.5 text-caption text-foreground-muted">
              <span aria-hidden className="size-2 shrink-0 rounded-xs bg-primary-forecast" />
              {goal.deadline === undefined
                ? t('forecast')
                : t('forecastBy', { month: format.monthShort(goal.deadline) })}
              <span className="font-medium text-foreground">
                <MoneyText value={view.forecast} />
              </span>
              <span className="text-foreground-subtle">
                ({format.percent(view.forecastPercent)})
              </span>
            </p>
            <GoalStatusLine
              goal={goal}
              view={view}
              onComplete={handlers.onComplete}
              onChangeDeadline={handlers.onChangeDeadline}
            />
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
        {!view.done && handlers.onContribute ? (
          <Button type="button" title={t('contributeHint')} onClick={handlers.onContribute}>
            <Plus aria-hidden className="size-icon-sm" />
            {t('contribute')}
          </Button>
        ) : null}
        {view.done && handlers.onInfo ? (
          <Button type="button" variant="outline" onClick={handlers.onInfo}>
            <History aria-hidden className="size-icon-sm" />
            {t('history')}
          </Button>
        ) : null}
        {view.savedThisMonth > 0 ? (
          <span className="numeric inline-flex items-center gap-1 rounded-full bg-primary-tint px-2 py-0.5 text-caption font-semibold whitespace-nowrap text-primary-text">
            <ArrowUp aria-hidden className="size-icon-2xs" />
            {t('thisMonth', { amount: format.currency(view.savedThisMonth) })}
          </span>
        ) : null}
        {view.done ? null : (
          <span className="ml-auto text-caption whitespace-nowrap text-foreground-subtle">
            {t.rich('remaining', { amount: format.currency(view.remaining), muted })}
          </span>
        )}
      </div>
    </section>
  )
}
