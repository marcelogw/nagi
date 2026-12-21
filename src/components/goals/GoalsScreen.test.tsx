import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Goal, SavingsEntry } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { makeGoal, makeSavingsEntry } from '@/domain/testing/fixtures'
import { messagesFor } from '@/i18n/locales'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { render, screen, waitFor, within } from '@/test/render'
import { GoalsScreen } from './GoalsScreen'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents

const RESERVE = makeGoal({
  id: 'reserve' as Uuid,
  name: 'Emergency fund',
  targetAmount: cents(2400000),
  deadline: m('2026-12'),
})
const LAPTOP = makeGoal({
  id: 'laptop' as Uuid,
  name: 'New laptop',
  targetAmount: cents(650000),
  deadline: m('2026-07'),
})
const COURSE = makeGoal({
  id: 'course' as Uuid,
  name: 'Language course',
  targetAmount: cents(300000),
  deadline: m('2026-05'),
})

let next = 0
function saved(goalId: string, amount: number, month: string, confirmed = true): SavingsEntry {
  next += 1
  return makeSavingsEntry({
    id: `savings-${next}` as Uuid,
    goalId: goalId as Uuid,
    month: m(month),
    amount: cents(amount),
    confirmed,
  })
}

function seed(goals: Goal[], entries: SavingsEntry[]) {
  usePlanningStore.setState({ installments: [], goals })
  const byMonth: Record<Month, SavingsEntry[]> = {}
  for (const entry of entries) (byMonth[entry.month] ??= []).push(entry)
  useLedgerStore.setState({ savingsEntries: byMonth })
}

const ids = (testIdPrefix: RegExp) =>
  screen.getAllByTestId(testIdPrefix).map((element) => element.dataset.testid)

describe('GoalsScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 16, 12, 0))
    useSettingsStore.setState({ currency: 'BRL' })
    seed(
      [RESERVE, LAPTOP, COURSE],
      [
        saved('reserve', 1460000, '2026-05'),
        saved('reserve', 100000, '2026-07'),
        saved('laptop', 650000, '2026-06'),
        saved('course', 120000, '2026-04'),
      ],
    )
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('with no goals', () => {
    beforeEach(() => seed([], []))

    it.each(['en', 'pt-BR'] as const)('shows the empty state alone in %s', (locale) => {
      render(<GoalsScreen />, { locale })

      expect(screen.getByTestId('goals-empty')).toHaveTextContent(
        messagesFor(locale).goals.empty.noGoals,
      )
      expect(screen.queryByTestId('goals-summary')).not.toBeInTheDocument()
      expect(screen.queryByTestId('goals-filter')).not.toBeInTheDocument()
    })
  })

  it('sums what every goal has saved', () => {
    render(<GoalsScreen />)

    const summary = screen.getByTestId('goals-summary')
    expect(summary).toHaveTextContent('R$23,300')
    expect(summary).toHaveTextContent('1 of 3')
    expect(screen.getByTestId('goals-count')).toHaveTextContent('3 goals')
  })

  it('orders by the nearest deadline first', () => {
    render(<GoalsScreen />)

    expect(ids(/^goal-card-/)).toEqual([
      'goal-card-course',
      'goal-card-laptop',
      'goal-card-reserve',
    ])
  })

  it('flags a goal past its deadline, and completes it from the card', async () => {
    const { user } = render(<GoalsScreen />)

    const course = screen.getByTestId('goal-card-course')
    expect(course).toHaveAttribute('data-status', 'overdue')
    expect(within(course).getByTestId('goal-overdue')).toHaveTextContent('May 2026')

    await user.click(within(course).getByRole('button', { name: /mark as done/i }))

    expect(usePlanningStore.getState().goals.find((goal) => goal.id === COURSE.id)?.status).toBe(
      'completed',
    )
    const card = screen.getByTestId('goal-card-course')
    expect(card).toHaveAttribute('data-status', 'completed')
    await waitFor(() => expect(within(card).getByRole('heading')).toHaveFocus())
  })

  it('does not call a goal marked done short of its target reached', async () => {
    const { user } = render(<GoalsScreen />)

    await user.click(screen.getByRole('button', { name: /mark as done/i }))

    const card = screen.getByTestId('goal-card-course')
    const copy = messagesFor('en').goals.card
    expect(card).toHaveTextContent(copy.completedShort)
    expect(card).not.toHaveTextContent(copy.reached)
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40')
  })

  it('draws a reached goal without a forecast band', () => {
    render(<GoalsScreen />)

    const laptop = screen.getByTestId('goal-card-laptop')
    expect(laptop).toHaveAttribute('data-status', 'reached')
    expect(within(laptop).queryByTestId('goal-forecast-band')).not.toBeInTheDocument()
    expect(
      within(screen.getByTestId('goal-card-reserve')).getByTestId('goal-forecast-band'),
    ).toBeInTheDocument()
  })

  it('draws no button for the forms and history that are not built yet', () => {
    render(<GoalsScreen />)

    const reserve = screen.getByTestId('goal-card-reserve')
    expect(within(reserve).queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument()
    expect(within(reserve).queryByRole('button', { name: /edit/i })).not.toBeInTheDocument()
    expect(within(reserve).getByTestId('goal-delete-reserve')).toBeInTheDocument()
  })

  it('filters the done goals, and says so when none is', async () => {
    const { user } = render(<GoalsScreen />)
    const filter = screen.getByTestId('goals-filter')

    await user.click(within(filter).getByRole('radio', { name: 'Done' }))
    expect(ids(/^goal-card-/)).toEqual(['goal-card-laptop'])

    await user.click(within(filter).getByRole('radio', { name: 'In progress' }))
    expect(ids(/^goal-card-/)).toEqual(['goal-card-course', 'goal-card-reserve'])

    seed([RESERVE], [])
    await user.click(within(filter).getByRole('radio', { name: 'Done' }))
    expect(screen.getByTestId('goals-empty-filter')).toHaveTextContent(
      messagesFor('en').goals.empty.noneDone,
    )
  })

  it('switches to the list view', async () => {
    const { user } = render(<GoalsScreen />)

    await user.click(screen.getByTestId('goals-view-list'))

    expect(screen.getByTestId('goals-list')).toHaveAttribute('data-view', 'list')
    expect(ids(/^goal-row-/)).toHaveLength(3)
    expect(screen.getByTestId('goals-view-list')).toHaveAttribute('aria-pressed', 'true')
  })

  it('deletes a goal only once confirmed', async () => {
    const { user } = render(<GoalsScreen />)

    await user.click(screen.getByTestId('goal-delete-reserve'))
    await user.click(screen.getByTestId('delete-goal-cancel'))
    expect(usePlanningStore.getState().goals).toHaveLength(3)

    await user.click(screen.getByTestId('goal-delete-reserve'))
    await user.click(screen.getByTestId('delete-goal-confirm'))
    expect(usePlanningStore.getState().goals.map((goal) => goal.id)).not.toContain(RESERVE.id)
    expect(screen.queryByTestId('goal-card-reserve')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Goals' })).toHaveFocus(),
    )
  })
})
