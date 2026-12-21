import { useTranslations } from 'use-intl'
import type { GoalFilter, GoalSort } from '@/domain/goal-list'
import type { GoalsView } from './GoalsToolbar'

/**
 * The words for the filter, the sort and the view, one literal key each —
 * `scripts/check-messages.mjs` can only trace a key written out in full.
 */
export function useGoalLabels() {
  const t = useTranslations('goals')
  const filter: Record<GoalFilter, string> = {
    all: t('filter.all'),
    'in-progress': t('filter.in-progress'),
    done: t('filter.done'),
  }
  const sortMenu: Record<GoalSort, string> = {
    deadline: t('sort.menu.deadline'),
    progress: t('sort.menu.progress'),
    remaining: t('sort.menu.remaining'),
    target: t('sort.menu.target'),
    name: t('sort.menu.name'),
  }
  const sortShort: Record<GoalSort, string> = {
    deadline: t('sort.short.deadline'),
    progress: t('sort.short.progress'),
    remaining: t('sort.short.remaining'),
    target: t('sort.short.target'),
    name: t('sort.short.name'),
  }
  const view: Record<GoalsView, string> = {
    cards: t('view.cards'),
    list: t('view.list'),
  }
  return { filter, sortMenu, sortShort, view }
}
