import { Target } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'
import { SegmentedControl } from '@/components/forms/SegmentedControl'
import { EmptyState } from '@/components/states/EmptyState'
import type { Goal } from '@/domain/entities'
import {
  describeGoal,
  filterGoals,
  goalsSummary,
  GOAL_FILTERS,
  sortGoals,
  type GoalFilter,
  type GoalSort,
} from '@/domain/goal-list'
import { currentMonth } from '@/domain/month'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { cn } from '@/lib/utils'
import { DeleteGoalDialog } from './DeleteGoalDialog'
import { GoalCard } from './GoalCard'
import { useGoalLabels } from './goalLabels'
import { GoalRow } from './GoalRow'
import { GoalsSummaryCard } from './GoalsSummaryCard'
import { GoalsToolbar, type GoalsView } from './GoalsToolbar'

/**
 * /goals — `ui-kit/metas.card.html`: the summary, the goals as cards or a
 * list with their progress and forecast band, a filter and a sort, and
 * delete with confirmation.
 *
 * The mockup's "New goal", "Save", Edit and the history open forms and a
 * detail that #176 and #177 build. Until then their buttons are not drawn:
 * a button that does nothing would look final. `GoalHandlers` already takes
 * them, so wiring one in is passing a handler.
 *
 * Filter, sort and view are screen state, not URL state: none of them
 * changes what the screen is about, only how it is laid out.
 */
export function GoalsScreen() {
  const t = useTranslations('goals')
  const locale = useLocale()
  const labels = useGoalLabels()
  const month = currentMonth()

  const goals = usePlanningStore((state) => state.goals)
  const completeGoal = usePlanningStore((state) => state.completeGoal)
  const deleteGoal = usePlanningStore((state) => state.deleteGoal)
  const savingsByMonth = useLedgerStore((state) => state.savingsEntries)

  const [filter, setFilter] = useState<GoalFilter>('all')
  const [sort, setSort] = useState<GoalSort>('deadline')
  const [view, setView] = useState<GoalsView>('cards')
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  // A closing dialog stays mounted for its exit animation, so it reads its
  // last target rather than the null closing it set.
  const lastDeleteTargetRef = useRef<Goal | null>(null)
  if (deleteTarget) lastDeleteTargetRef.current = deleteTarget
  const deleteTargetForDisplay = deleteTarget ?? lastDeleteTargetRef.current

  const entries = useMemo(() => Object.values(savingsByMonth).flat(), [savingsByMonth])
  const summary = useMemo(() => goalsSummary(goals, entries, month), [goals, entries, month])
  const shown = useMemo(() => {
    const collator = new Intl.Collator(locale)
    const sorted = sortGoals(
      filterGoals(goals, entries, month, filter),
      entries,
      month,
      sort,
      collator.compare,
    )
    return sorted.map((goal) => ({ goal, view: describeGoal(goal, entries, month) }))
  }, [goals, entries, month, filter, sort, locale])

  function handleComplete(goal: Goal) {
    completeGoal(goal.id)
    // The button that did it is gone with the overdue notice. Focus goes to
    // the goal's name, or to the screen's heading when the filter hid it.
    setTimeout(() => {
      const name = document.getElementById(`goal-name-${goal.id}`)
      ;(name ?? headingRef.current)?.focus()
    }, 0)
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return
    deleteGoal(deleteTarget.id)
    setDeleteTarget(null)
    // The card that opened the dialog is gone; the screen's heading is the
    // nearest place that still exists.
    setTimeout(() => headingRef.current?.focus(), 0)
  }

  const filterOptions = GOAL_FILTERS.map((value) => ({ value, label: labels.filter[value] }))
  const Item = view === 'list' ? GoalRow : GoalCard

  return (
    <div className="flex flex-col gap-5" data-testid="goals-screen">
      <div className="flex flex-col gap-4 wide:flex-row wide:items-start wide:justify-between wide:gap-6">
        <div className="flex flex-col gap-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="font-heading text-title font-extrabold tracking-tight text-foreground outline-none"
          >
            {t('screen.title')}
          </h2>
          <p className="text-body text-foreground-muted">{t('screen.subtitle')}</p>
        </div>
        {goals.length > 0 ? (
          <div className="whitespace-nowrap wide:w-fit">
            <SegmentedControl
              options={filterOptions}
              value={filter}
              onChange={setFilter}
              label={t('filter.label')}
              data-testid="goals-filter"
            />
          </div>
        ) : null}
      </div>

      {goals.length === 0 ? (
        <EmptyState
          accent="coral"
          icon={<Target aria-hidden className="size-icon-xl" />}
          title={t('empty.title')}
          message={t('empty.noGoals')}
          testId="goals-empty"
        />
      ) : (
        <>
          <GoalsSummaryCard summary={summary} />
          <GoalsToolbar
            count={shown.length}
            sort={sort}
            onSortChange={setSort}
            view={view}
            onViewChange={setView}
          />
          {shown.length === 0 ? (
            <EmptyState
              accent="coral"
              icon={<Target aria-hidden className="size-icon-xl" />}
              title={t('empty.title')}
              message={filter === 'done' ? t('empty.noneDone') : t('empty.noGoals')}
              testId="goals-empty-filter"
            />
          ) : (
            <div
              data-testid="goals-list"
              data-view={view}
              className={cn(
                'grid grid-cols-1 content-start',
                view === 'list' ? 'gap-2.5' : 'gap-4 wide:grid-cols-2',
              )}
            >
              {shown.map(({ goal, view: goalView }) => (
                <Item
                  key={goal.id}
                  goal={goal}
                  view={goalView}
                  handlers={{
                    onDelete: () => setDeleteTarget(goal),
                    onComplete: () => handleComplete(goal),
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}

      <DeleteGoalDialog
        goalName={deleteTargetForDisplay?.name ?? ''}
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  )
}
