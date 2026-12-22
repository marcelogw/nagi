import { ArrowDownLeft, ArrowUpRight, CircleAlert, CircleCheck, PiggyBank } from 'lucide-react'
import type { ReactNode } from 'react'
import { useId } from 'react'
import { useTranslations } from 'use-intl'
import { MoneyText, type MoneyTone } from '@/components/data-display/MoneyText'
import type { Cents } from '@/domain/money'
import type { MonthSummary } from '@/domain/totals'
import { cn } from '@/lib/utils'

type MonthSummaryCardProps = {
  /** The month's totals, from `domain/totals.ts` — nothing is summed here. */
  summary: MonthSummary
}

/**
 * "Resumo do mês" — the cascade Entrou − Saiu − Guardou = Sobrou.
 *
 * From 960px up it is the anchor's right rail (`ui-kit/visao-mensal.card.html`):
 * the subtractions spell their minus, a rule closes the cascade and Sobrou
 * carries an icon. Below it is the summary card at the top of the scroll
 * (`responsivo.card.html`): muted labels, no minus and no rule, and Sobrou as
 * the screen's one large number.
 *
 * Sobrou is coloured by its sign: teal when the month closes at or above zero,
 * amber — calm attention, never red — when it spent and saved more than came
 * in. Amber has no tint, so the box is the solid pair the `warning` Badge
 * uses, and its alert icon shows at every width.
 */
export function MonthSummaryCard({ summary }: MonthSummaryCardProps) {
  const t = useTranslations('monthlyView.summary')
  const titleId = useId()
  const short = summary.netBalance < 0
  const BalanceIcon = short ? CircleAlert : CircleCheck

  return (
    <section
      aria-labelledby={titleId}
      data-testid="month-summary"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm"
    >
      <h3
        id={titleId}
        className="text-caption font-medium tracking-caps text-foreground-muted uppercase"
      >
        {t('title')}
      </h3>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <SummaryLine
            icon={<ArrowDownLeft className="size-icon-sm text-success" />}
            label={t('income')}
            value={summary.income}
            tone="income"
            testId="month-summary-income"
          />
          <SummaryLine
            icon={<ArrowUpRight className="size-icon-sm text-foreground-subtle" />}
            label={t('expenses')}
            value={summary.expenses}
            tone="expense"
            subtracted
            testId="month-summary-expenses"
          />
          <SummaryLine
            icon={<PiggyBank className="size-icon-sm text-primary" />}
            label={t('savings')}
            value={summary.savings}
            tone="savings"
            subtracted
            testId="month-summary-savings"
          />
        </div>
        <div aria-hidden className="hidden h-px bg-border wide:block" />
        <div
          data-testid="month-summary-net-balance"
          data-sign={short ? 'negative' : 'positive'}
          className={cn(
            'flex items-center gap-2.5 rounded-md border px-3.5 py-3 wide:rounded-sm wide:px-3 wide:py-2.5',
            short
              ? 'border-warning bg-warning text-warning-foreground'
              : 'border-success/40 bg-success-tint text-foreground',
          )}
        >
          <BalanceIcon
            aria-hidden
            className={cn('size-icon-sm shrink-0', !short && 'hidden text-success-text wide:block')}
          />
          <span className="flex-1 font-heading text-body font-bold wide:font-sans wide:font-semibold">
            {t('netBalance')}
          </span>
          <span
            className={cn(
              'text-title font-extrabold wide:text-subhead wide:font-semibold',
              !short && 'text-success-text',
            )}
          >
            <MoneyText value={summary.netBalance} />
          </span>
        </div>
      </div>
    </section>
  )
}

type SummaryLineProps = {
  icon: ReactNode
  label: string
  value: Cents
  tone: MoneyTone
  /** Spelled "− Saiu" in the rail, where the cascade reads as a sum. */
  subtracted?: boolean
  testId: string
}

function SummaryLine({ icon, label, value, tone, subtracted = false, testId }: SummaryLineProps) {
  const t = useTranslations('monthlyView.summary')
  return (
    <div className="flex items-center gap-2" data-testid={testId}>
      <span aria-hidden className="flex shrink-0">
        {icon}
      </span>
      <span className="flex-1 text-body text-foreground-muted wide:text-foreground">
        {subtracted ? (
          <>
            <span className="wide:hidden">{label}</span>
            <span className="hidden wide:inline">{t('subtracted', { label })}</span>
          </>
        ) : (
          label
        )}
      </span>
      <span className="text-body font-medium">
        <MoneyText value={value} tone={tone} />
      </span>
    </div>
  )
}
