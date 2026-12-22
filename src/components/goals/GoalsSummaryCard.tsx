import { PiggyBank, Trophy } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText } from '@/components/data-display/MoneyText'
import { wholePercent, type GoalsSummary } from '@/domain/goal-list'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { GoalProgressBar } from './GoalProgressBar'

/**
 * The longest amount, in characters, that the hero size fits inside the card on
 * a 360px phone: "US$ 4.176,00". A longer one takes the next size down there.
 */
const HERO_AMOUNT_MAX_CHARS = 12

type GoalsSummaryCardProps = {
  summary: GoalsSummary
}

/**
 * The summary over the list (`metas.card.html`, `renderResumo`): what is
 * saved across every goal against every target, with a bar and the note
 * that reads the forecast band, then this month's saving and how many goals
 * are done. The saved total is the screen's one hero figure. Below 960px
 * the two halves stack, the rule between them turning on its side.
 */
export function GoalsSummaryCard({ summary }: GoalsSummaryCardProps) {
  const t = useTranslations('goals.summary')
  const format = useFormatters()
  const share = summary.target > 0 ? Math.min(1, summary.saved / summary.target) : 0
  const percent = wholePercent(summary.saved, summary.target)

  const isLongAmount = format.currency(summary.saved).length > HERO_AMOUNT_MAX_CHARS

  return (
    <section
      data-testid="goals-summary"
      className="flex flex-col gap-5 rounded-lg border border-border bg-surface p-5 shadow-sm wide:flex-row wide:items-center wide:gap-7"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="flex flex-wrap items-baseline gap-2">
          <span className="text-body text-foreground-muted">{t('saved')}</span>
          <span
            className={cn(
              'font-heading leading-none font-extrabold text-primary',
              isLongAmount ? 'text-title wide:text-display' : 'text-display',
            )}
          >
            <MoneyText value={summary.saved} />
          </span>
          <span className="numeric text-body text-foreground-muted">
            {t('ofTarget', { target: format.currency(summary.target), count: summary.count })}
          </span>
        </p>
        <GoalProgressBar
          size="summary"
          label={t('progressLabel')}
          percent={percent}
          share={share}
        />
        <p className="text-caption text-foreground-subtle">
          {t.rich('note', {
            percent: format.percent(percent),
            muted: (chunks: ReactNode) => <span className="text-foreground-muted">{chunks}</span>,
          })}
        </p>
      </div>

      <div aria-hidden className="h-px self-stretch bg-border wide:h-auto wide:w-px" />

      <div className="flex flex-wrap gap-x-7 gap-y-4 wide:flex-col wide:flex-nowrap">
        <Stat
          icon={<PiggyBank className="size-icon-md" />}
          tone="primary"
          label={t('thisMonth')}
          value={
            <span className="text-subhead font-semibold text-foreground">
              <MoneyText value={summary.savedThisMonth} />
            </span>
          }
        />
        <Stat
          icon={<Trophy className="size-icon-md" />}
          tone="neutral"
          label={t('done')}
          value={
            <span className="text-subhead font-semibold text-foreground">
              <span className="numeric">{summary.done}</span>{' '}
              <span className="text-body font-medium text-foreground-muted">
                {t('doneOf', { count: summary.count })}
              </span>
            </span>
          }
        />
      </div>
    </section>
  )
}

function Stat({
  icon,
  tone,
  label,
  value,
}: {
  icon: ReactNode
  tone: 'primary' | 'neutral'
  label: string
  value: ReactNode
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden
        className={cn(
          'flex size-icon-tile shrink-0 items-center justify-center rounded-sm',
          tone === 'primary'
            ? 'bg-primary-tint text-primary-text'
            : 'bg-surface-muted text-foreground-muted',
        )}
      >
        {icon}
      </span>
      <div className="flex flex-col">
        <span className="text-caption font-medium tracking-caps text-foreground-subtle uppercase">
          {label}
        </span>
        {value}
      </div>
    </div>
  )
}
