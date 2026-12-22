import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { LayoutDashboard } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { SegmentedControl } from '@/components/forms/SegmentedControl'
import { EmptyState } from '@/components/states/EmptyState'
import { Button } from '@/components/ui/button'
import {
  ANALYTICS_WINDOWS,
  averageExpenses,
  categoryDistribution,
  DEFAULT_ANALYTICS_WINDOW,
  latestChange,
  monthlySummaries,
  windowSummary,
  type AnalyticsWindow,
  type MonthColumns,
} from '@/domain/analytics'
import { currentMonth } from '@/domain/month'
import { useWindowColumns } from '@/hooks/use-window-columns'
import { useFormatters } from '@/i18n/formatters'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/stores/catalog-store'
import { MonthlyBarsCard } from './MonthlyBarsCard'
import { SavingsLinesCard } from './SavingsLinesCard'
import { SpendingDonutCard } from './SpendingDonutCard'
import { WindowSummaryTiles } from './WindowSummaryTiles'

type DashboardScreenProps = {
  /** How many months to compare — the route's search param, never store state. */
  window: AnalyticsWindow
  onWindowChange: (window: AnalyticsWindow) => void
}

/** The route's component. A window the URL does not name is the default one. */
export function DashboardRoute() {
  const { window = DEFAULT_ANALYTICS_WINDOW } = useSearch({ from: '/dashboard' })
  const navigate = useNavigate()
  return (
    <DashboardScreen
      window={window}
      // Replaced, not pushed: Back leaves the dashboard instead of walking
      // through every window that was looked at. The page stays where it was
      // scrolled to: it is the same screen, over other months.
      onWindowChange={(next) =>
        void navigate({
          to: '/dashboard',
          search: { window: next },
          replace: true,
          resetScroll: false,
        })
      }
    />
  )
}

function hasRows({ income, expense, savings }: MonthColumns): boolean {
  return income.length > 0 || expense.length > 0 || savings.length > 0
}

/**
 * /dashboard — `ui-kit/painel.card.html`: the title, the months being compared,
 * the window control, which is the only control there is, the window's four
 * totals, the monthly bars and, side by side from 1200px up, the two lines and
 * the donut. With nothing spent there is no donut, and the lines take the row.
 *
 * With nothing recorded yet the control goes too, as /goals hides its filter
 * (`docs/decisions.md`, "The Painel's window and empty states").
 */
export function DashboardScreen({ window, onWindowChange }: DashboardScreenProps) {
  const t = useTranslations('dashboard')
  const format = useFormatters()
  const categories = useCatalogStore((state) => state.categories)
  const month = currentMonth()
  const columns = useWindowColumns(window, month)

  const months = monthlySummaries(columns)
  const distribution = categoryDistribution(
    columns.flatMap(({ expense }) => expense),
    categories,
    columns.length,
  )

  const first = columns.at(0)
  const last = columns.at(-1)
  const range = first && last ? format.monthRange(first.month, last.month) : null

  const windowLabels: Record<AnalyticsWindow, string> = {
    'two-months': t('window.two-months'),
    quarter: t('window.quarter'),
    'half-year': t('window.half-year'),
    year: t('window.year'),
  }

  return (
    <div className="flex flex-col gap-5" data-testid="dashboard-screen">
      <div className="flex flex-col gap-4 wide:flex-row wide:items-start wide:justify-between wide:gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-title font-extrabold tracking-tight text-foreground">
            {t('title')}
          </h2>
          <p className="text-body text-foreground-muted" data-testid="dashboard-subtitle">
            {range === null ? t('subtitle') : t('subtitleRange', { range })}
          </p>
        </div>
        {range === null ? null : (
          <div className="whitespace-nowrap wide:w-fit">
            <SegmentedControl
              options={ANALYTICS_WINDOWS.map((value) => ({ value, label: windowLabels[value] }))}
              value={window}
              onChange={onWindowChange}
              label={t('window.label')}
              data-testid="dashboard-window"
            />
          </div>
        )}
      </div>

      {columns.some(hasRows) ? (
        <>
          <WindowSummaryTiles summary={windowSummary(months)} change={latestChange(months)} />
          <MonthlyBarsCard months={months} />
          <div
            className={cn('grid grid-cols-1 gap-5', distribution.length > 0 && 'rail:grid-cols-2')}
          >
            <SavingsLinesCard months={months} />
            {range !== null && distribution.length > 0 ? (
              <SpendingDonutCard
                lines={distribution}
                total={windowSummary(months).expenses}
                average={averageExpenses(months)}
                range={range}
              />
            ) : null}
          </div>
        </>
      ) : (
        <EmptyState
          accent="coral"
          icon={<LayoutDashboard aria-hidden className="size-icon-xl" />}
          title={range === null ? t('empty.title') : t('empty.windowTitle')}
          message={range === null ? t('empty.message') : t('empty.windowMessage')}
          testId="dashboard-empty"
          action={
            <Button asChild>
              <Link to="/months/$month" params={{ month }} data-testid="dashboard-empty-action">
                {t('empty.action', { month: format.monthName(month) })}
              </Link>
            </Button>
          }
        />
      )}
    </div>
  )
}
