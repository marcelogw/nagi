import { CheckCircle2, Plus, RotateCcw, Target } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'use-intl'
import { SegmentedControl } from '@/components/forms/SegmentedControl'
import { EmptyState } from '@/components/states/EmptyState'
import { Button } from '@/components/ui/button'
import type { Goal } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import { goalHistory } from '@/domain/goal-history'
import {
  describeGoal,
  filterGoals,
  goalsSummary,
  GOAL_FILTERS,
  sortGoals,
  type GoalFilter,
  type GoalView,
  type GoalSort,
} from '@/domain/goal-list'
import { currentMonth } from '@/domain/month'
import { useReportStaleWrite } from '@/hooks/use-report-stale-write'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useToastStore } from '@/stores/toast-store'
import { cn } from '@/lib/utils'
import { ContributionDialog } from './ContributionDialog'
import { DeleteGoalDialog } from './DeleteGoalDialog'
import { GoalCard } from './GoalCard'
import { GoalFormDialog, type GoalFormFocus } from './GoalFormDialog'
import { GoalHistoryDialog } from './GoalHistoryDialog'
import { useGoalLabels } from './goalLabels'
import { GoalRow } from './GoalRow'
import { GoalsSummaryCard } from './GoalsSummaryCard'
import { GoalsToolbar, type GoalsView } from './GoalsToolbar'

/**
 * /goals — `ui-kit/metas.card.html`: the summary, the goals as cards or a
 * list with their progress and forecast band, a filter and a sort, "New
 * goal" and Edit on the goal form, "Save" on the contribution form, a
 * goal's history, and delete with confirmation.
 *
 * The history is the one overlay in the URL — /goals/$goalId, so a goal is
 * addressable — and `GoalsRoute` drives it through the props; the others are
 * screen state. Left without `onOpenHistory`, no history button is drawn.
 *
 * Filter, sort and view are screen state, not URL state: none of them
 * changes what the screen is about, only how it is laid out.
 */
type GoalsScreenProps = {
  /** The goal whose history is open. */
  historyGoalId?: string
  onOpenHistory?: (goalId: Uuid) => void
  onCloseHistory?: () => void
}

export function GoalsScreen({ historyGoalId, onOpenHistory, onCloseHistory }: GoalsScreenProps) {
  const t = useTranslations('goals')
  const locale = useLocale()
  const labels = useGoalLabels()
  const month = currentMonth()

  const goals = usePlanningStore((state) => state.goals)
  const completeGoal = usePlanningStore((state) => state.completeGoal)
  const reactivateGoal = usePlanningStore((state) => state.reactivateGoal)
  const showToast = useToastStore((state) => state.show)
  const reportStaleWrite = useReportStaleWrite()
  const deleteGoal = usePlanningStore((state) => state.deleteGoal)
  const savingsByMonth = useLedgerStore((state) => state.savingsEntries)

  const [filter, setFilter] = useState<GoalFilter>('all')
  const [sort, setSort] = useState<GoalSort>('deadline')
  const [view, setView] = useState<GoalsView>('cards')
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null)
  // `goal: undefined` is "New goal".
  const [formTarget, setFormTarget] = useState<{ goal?: Goal; focus: GoalFormFocus } | null>(null)
  const [contributeTarget, setContributeTarget] = useState<Goal | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const historyGoal = goals.find((goal) => goal.id === historyGoalId)

  // A closing dialog stays mounted for its exit animation, so it reads its
  // last target rather than the null closing it set.
  const lastDeleteTargetRef = useRef<Goal | null>(null)
  if (deleteTarget) lastDeleteTargetRef.current = deleteTarget
  const deleteTargetForDisplay = deleteTarget ?? lastDeleteTargetRef.current
  const lastFormTargetRef = useRef<{ goal?: Goal; focus: GoalFormFocus } | null>(null)
  if (formTarget) lastFormTargetRef.current = formTarget
  const formTargetForDisplay = formTarget ?? lastFormTargetRef.current
  const lastContributeTargetRef = useRef<Goal | null>(null)
  if (contributeTarget) lastContributeTargetRef.current = contributeTarget
  const contributeTargetForDisplay = contributeTarget ?? lastContributeTargetRef.current
  const lastHistoryGoalRef = useRef<Goal | undefined>(undefined)
  // Frozen as the panel opens: reactivating must not redraw it (its footer
  // goes) while it animates out.
  if (historyGoal && lastHistoryGoalRef.current?.id !== historyGoal.id) {
    lastHistoryGoalRef.current = historyGoal
  }
  const historyGoalForDisplay = lastHistoryGoalRef.current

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

  const history = useMemo(
    () => (historyGoalForDisplay ? goalHistory(historyGoalForDisplay, entries) : undefined),
    [historyGoalForDisplay, entries],
  )

  function handleReactivate() {
    if (!historyGoal) return
    reactivateGoal(historyGoal.id)
    showToast({
      message: t('completed.reactivated', { name: historyGoal.name }),
      icon: RotateCcw,
    })
    onCloseHistory?.()
  }

  // Frozen as the dialog opens: the save it makes must not redraw it while it animates out.
  const [contributeView, setContributeView] = useState<GoalView | undefined>(undefined)

  function handleComplete(goal: Goal) {
    completeGoal(goal.id)
    // Completing takes one click, so it can be taken back
    // (`docs/decisions.md`, "Completing a goal can be undone").
    showToast({
      message: t('completed.toast', { name: goal.name }),
      icon: CheckCircle2,
      action: {
        label: t('completed.undo'),
        // The goal may have been deleted while the toast was up.
        run: () => {
          if (usePlanningStore.getState().goals.some((g) => g.id === goal.id)) {
            reactivateGoal(goal.id)
          }
        },
      },
    })
    // The button that did it is gone with the overdue notice. Focus goes to
    // the goal's name, or to the screen's heading when the filter hid it.
    setTimeout(() => {
      const name = document.getElementById(`goal-name-${goal.id}`)
      ;(name ?? headingRef.current)?.focus()
    }, 0)
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return
    try {
      deleteGoal(deleteTarget.id)
    } catch (error) {
      reportStaleWrite(error)
    }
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
        <div className="flex flex-wrap items-center gap-3">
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
          <Button
            type="button"
            size="default"
            data-testid="goals-new"
            onClick={() => setFormTarget({ focus: 'name' })}
          >
            <Plus aria-hidden className="size-icon-sm" />
            {t('screen.new')}
          </Button>
        </div>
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
                    onContribute: () => {
                      setContributeView(goalView)
                      setContributeTarget(goal)
                    },
                    onInfo: onOpenHistory ? () => onOpenHistory(goal.id) : undefined,
                    onEdit: () => setFormTarget({ goal, focus: 'name' }),
                    onChangeDeadline: () => setFormTarget({ goal, focus: 'deadline' }),
                    onDelete: () => setDeleteTarget(goal),
                    onComplete: () => handleComplete(goal),
                  }}
                />
              ))}
            </div>
          )}
        </>
      )}

      <GoalFormDialog
        // A new key per target: the form reads its values once, on mount.
        key={formTargetForDisplay?.goal?.id ?? 'new'}
        open={formTarget !== null}
        onOpenChange={(open) => {
          if (!open) setFormTarget(null)
        }}
        goal={formTargetForDisplay?.goal}
        focus={formTargetForDisplay?.focus}
        // "Change deadline" goes with the overdue notice its save clears.
        fallbackFocus={() =>
          document.getElementById(`goal-name-${formTargetForDisplay?.goal?.id ?? ''}`) ??
          headingRef.current
        }
      />

      <ContributionDialog
        // A new key per goal: the form reads its prefill once, on mount.
        key={`contribute-${contributeTargetForDisplay?.id ?? ''}`}
        open={contributeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setContributeTarget(null)
        }}
        goal={contributeTargetForDisplay ?? undefined}
        view={contributeView}
        entries={entries}
        // A save can take the goal to its target, which removes its "Save".
        fallbackFocus={() =>
          document.getElementById(`goal-name-${contributeTargetForDisplay?.id ?? ''}`) ??
          headingRef.current
        }
      />

      <GoalHistoryDialog
        open={historyGoal !== undefined}
        onOpenChange={(open) => {
          if (!open) onCloseHistory?.()
        }}
        goal={historyGoalForDisplay}
        history={history}
        onReactivate={handleReactivate}
        fallbackFocus={() =>
          document.getElementById(`goal-name-${historyGoalForDisplay?.id ?? ''}`) ??
          headingRef.current
        }
      />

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
