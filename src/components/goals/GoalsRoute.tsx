import { useNavigate, useParams, useRouter } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import type { Uuid } from '@/domain/ids'
import { usePlanningStore } from '@/stores/planning-store'
import { GoalsScreen } from './GoalsScreen'

/**
 * /goals and /goals/$goalId: the goals screen, with the goal's history open
 * when the URL names one. Mounted by both routes alike, so the screen's
 * filter, sort and view survive opening and closing the history.
 */
export function GoalsRoute() {
  const navigate = useNavigate()
  const router = useRouter()
  const { goalId } = useParams({ strict: false })
  const known = usePlanningStore((state) => state.goals.some((goal) => goal.id === goalId))
  // Opened from the screen, closing goes back a step, so Back afterwards
  // leaves /goals instead of reopening the history. Arrived at by a link,
  // there is no step of ours to go back to.
  const openedHereRef = useRef(false)

  // An id that names no goal — a stale link, or a goal deleted since — shows
  // the goals rather than an empty history.
  useEffect(() => {
    if (goalId !== undefined && !known) void navigate({ to: '/goals', replace: true })
  }, [goalId, known, navigate])

  function openHistory(id: Uuid) {
    openedHereRef.current = true
    void navigate({ to: '/goals/$goalId', params: { goalId: id } })
  }

  function closeHistory() {
    if (openedHereRef.current) {
      openedHereRef.current = false
      router.history.back()
    } else {
      void navigate({ to: '/goals', replace: true })
    }
  }

  return (
    <GoalsScreen historyGoalId={goalId} onOpenHistory={openHistory} onCloseHistory={closeHistory} />
  )
}
