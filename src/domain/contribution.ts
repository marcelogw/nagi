/**
 * A goal contribution — "Guardar para “{name}”" (`ui-kit/metas.card.html`,
 * `openAporte`): the quick amounts it offers, the places it suggests, and the
 * savings entry it saves. Pure — today's date is passed in, never read from a
 * clock.
 *
 * A contribution is a confirmed savings entry linked to the goal, named after
 * it, in the `objectives` category (`docs/decisions.md`, "A goal contribution
 * is a confirmed savings entry").
 */
import type { IsoDate } from './date'
import {
  SYSTEM_CATEGORY_IDS,
  type Category,
  type CategoryId,
  type Goal,
  type SavingsEntry,
} from './entities'
import type { EntryDraft } from './ledger'
import type { Cents, ParsedAmount } from './money'

/** The seeded savings category a contribution goes into while it exists. */
export const CONTRIBUTION_CATEGORY_ID = 'objectives' as CategoryId

/** The quick amounts the mockup offers — 100, 250, 500 — each only when it does not overshoot what is missing. */
export const QUICK_CONTRIBUTION_AMOUNTS = [10000, 25000, 50000] as const satisfies readonly number[]

/** "Completar · {missing}" is offered only up to 2000 — a bigger remainder is not a quick amount. */
export const COMPLETE_CHIP_MAX = 200000 as Cents

export type ContributionChip = {
  amount: Cents
  /** The chip that is exactly what is missing: "Completar · {amount}". */
  completes: boolean
}

/**
 * The quick amounts for a goal still missing `remaining`: 100, 250 and 500
 * when they fit, then what is missing itself when it is at most
 * `COMPLETE_CHIP_MAX` and not already one of them. Nothing missing, nothing
 * offered.
 */
export function contributionChips(remaining: Cents): ContributionChip[] {
  const quick: ContributionChip[] = QUICK_CONTRIBUTION_AMOUNTS.filter(
    (amount) => amount <= remaining,
  ).map((amount) => ({ amount: amount as Cents, completes: amount === remaining }))
  const completeOffered =
    remaining <= 0 || remaining > COMPLETE_CHIP_MAX || quick.some((chip) => chip.completes)
  return completeOffered ? quick : [...quick, { amount: remaining, completes: true }]
}

/** The goal's entries that name a place, newest first — by date, then by when they were entered. */
function placedEntriesOf(goal: Goal, entries: readonly SavingsEntry[]): SavingsEntry[] {
  return entries
    .filter((entry) => entry.goalId === goal.id && (entry.location ?? '').trim() !== '')
    .toSorted((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}

/** Every place money for this goal was left, each once, the most recent first — the "Local" suggestions. */
export function contributionPlaces(goal: Goal, entries: readonly SavingsEntry[]): string[] {
  return [...new Set(placedEntriesOf(goal, entries).map((entry) => (entry.location ?? '').trim()))]
}

export type ContributionValues = {
  amount: ParsedAmount
  location: string
  yieldRate: string
}

/**
 * A fresh form: no amount, and the place and return of the goal's latest
 * contribution that named a place — the mockup prefills the last place, and
 * its return with it. Only money actually put away counts: a forecast, or an
 * entry dated after `today`, is a plan, not where the money is
 * (`docs/decisions.md`, "The Guardar form prefills from the last real
 * contribution").
 */
export function contributionValuesOf(
  goal: Goal,
  entries: readonly SavingsEntry[],
  today: IsoDate,
): ContributionValues {
  const last = placedEntriesOf(goal, entries).find(
    (entry) => entry.confirmed && entry.date <= today,
  )
  return {
    amount: { status: 'empty' },
    location: last?.location?.trim() ?? '',
    yieldRate: last?.yieldRate?.trim() ?? '',
  }
}

/** `objectives` while it is a savings category, else the savings system category, which always is. */
export function contributionCategoryId(categories: readonly Category[]): CategoryId {
  const objectives = categories.find((category) => category.id === CONTRIBUTION_CATEGORY_ID)
  return objectives?.type === 'savings' ? objectives.id : SYSTEM_CATEGORY_IDS.savings
}

export type ContributionErrors = {
  amount?: 'required' | 'unreadable' | 'notPositive'
}

export type ContributionResult =
  { ok: true; draft: EntryDraft<SavingsEntry> } | { ok: false; errors: ContributionErrors }

/**
 * The savings entry the contribution saves, or what is wrong with it: a
 * confirmed entry dated `date`, named after the goal and linked to it. A
 * blank place or return is left off the entry rather than stored empty.
 */
export function validateContribution(
  values: ContributionValues,
  goal: Goal,
  categories: readonly Category[],
  date: IsoDate,
): ContributionResult {
  const { amount } = values
  if (amount.status === 'empty') return { ok: false, errors: { amount: 'required' } }
  if (amount.status === 'invalid') return { ok: false, errors: { amount: 'unreadable' } }
  if (amount.cents <= 0) return { ok: false, errors: { amount: 'notPositive' } }

  const location = values.location.trim()
  const yieldRate = values.yieldRate.trim()
  return {
    ok: true,
    draft: {
      name: goal.name,
      date,
      amount: amount.cents,
      categoryId: contributionCategoryId(categories),
      goalId: goal.id,
      confirmed: true,
      ...(location !== '' ? { location } : {}),
      ...(yieldRate !== '' ? { yieldRate } : {}),
    },
  }
}
