/**
 * A goal's history — "Movimentações · {name}" (`ui-kit/metas.card.html`,
 * `openHistorico`): the money actually put away for it, newest first, and
 * "where it is stored", the same money added up by the place it was left.
 * Pure.
 *
 * A movement is a confirmed savings entry linked to the goal — exactly what
 * the goal's saved total counts, so the history adds up to the number on its
 * card. A forecast is a plan, not a movement, and is left out
 * (`docs/decisions.md`, "A goal's history").
 */
import type { Goal, SavingsEntry } from './entities'
import { sum, type Cents } from './money'

/** Newest first — by date, then by when it was entered. */
export function latestFirst(a: SavingsEntry, b: SavingsEntry): number {
  return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
}

/**
 * One place money for the goal sits. `location` is `''` for money saved with
 * no place given — it still counts, under a place of its own. `yieldRate` is
 * the return most recently noted for the place, `''` when none ever was.
 */
export type GoalPlace = {
  location: string
  total: Cents
  yieldRate: string
}

export type GoalHistory = {
  movements: SavingsEntry[]
  /** Largest first; a tie goes by name, so the order never shuffles between renders. */
  places: GoalPlace[]
  total: Cents
}

function byName(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

export function goalHistory(goal: Goal, entries: readonly SavingsEntry[]): GoalHistory {
  const movements = entries
    .filter((entry) => entry.goalId === goal.id && entry.confirmed)
    .toSorted(latestFirst)

  const byPlace = new Map<string, SavingsEntry[]>()
  for (const entry of movements) {
    const location = (entry.location ?? '').trim()
    const placed = byPlace.get(location)
    if (placed) placed.push(entry)
    else byPlace.set(location, [entry])
  }
  const places = [...byPlace]
    .map(([location, placed]) => ({
      location,
      total: sum(placed.map((entry) => entry.amount)),
      // `placed` keeps the movements' newest-first order.
      yieldRate: placed.map((entry) => (entry.yieldRate ?? '').trim()).find(Boolean) ?? '',
    }))
    .toSorted((a, b) => b.total - a.total || byName(a.location, b.location))

  return { movements, places, total: sum(movements.map((entry) => entry.amount)) }
}
