import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import type { IsoDate } from '@/domain/date'
import type { Goal, SavingsEntry } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { makeGoal, makeSavingsEntry } from '@/domain/testing/fixtures'
import { messagesFor } from '@/test/messages'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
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

  it('draws Save, and a history button only when the screen can open one', () => {
    const { unmount } = render(<GoalsScreen />)
    const reserve = screen.getByTestId('goal-card-reserve')
    expect(within(reserve).getByRole('button', { name: /^save$/i })).toBeInTheDocument()
    expect(within(reserve).queryByRole('button', { name: /history/i })).not.toBeInTheDocument()
    expect(within(reserve).getByRole('button', { name: 'Edit Emergency fund' })).toBeInTheDocument()
    unmount()

    render(<GoalsScreen onOpenHistory={vi.fn()} />)
    expect(
      within(screen.getByTestId('goal-card-reserve')).getByRole('button', {
        name: 'History of Emergency fund',
      }),
    ).toBeInTheDocument()
  })

  it('offers no "Save" on a goal that reached its target', () => {
    render(<GoalsScreen />)

    const laptop = screen.getByTestId('goal-card-laptop')
    expect(within(laptop).queryByRole('button', { name: /^save$/i })).not.toBeInTheDocument()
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

  describe('the goal form', () => {
    const goal = (id: string) => usePlanningStore.getState().goals.find((g) => g.id === id)

    it('creates a goal from "New goal", with the picked icon and deadline', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByTestId('goals-new'))
      const form = screen.getByRole('dialog', { name: 'New goal' })
      expect(within(form).getByTestId('goal-name')).toHaveFocus()

      await user.type(within(form).getByTestId('goal-name'), '  Trip  ')
      await user.type(within(form).getByTestId('goal-target'), '9000')
      await user.clear(within(form).getByTestId('goal-deadline-year'))
      await user.type(within(form).getByTestId('goal-deadline-year'), '2027')
      await user.click(within(form).getByRole('button', { name: 'plane' }))
      await user.click(screen.getByTestId('goal-form-save'))

      const created = usePlanningStore.getState().goals.find((g) => g.name === 'Trip')
      expect(created).toMatchObject({
        icon: 'plane',
        targetAmount: 900000,
        deadline: '2027-12',
        status: 'active',
      })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe('Goal created')
    })

    it('saves nothing until the form is right, and says why', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByTestId('goals-new'))
      await user.click(screen.getByTestId('goal-form-save'))

      const form = screen.getByRole('dialog', { name: 'New goal' })
      const copy = messagesFor('en').goals.form.errors
      expect(form).toHaveTextContent(copy.nameRequired)
      expect(form).toHaveTextContent(copy.targetRequired)
      expect(usePlanningStore.getState().goals).toHaveLength(3)
    })

    it('refuses a deadline before the current month', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByTestId('goals-new'))
      const form = screen.getByRole('dialog', { name: 'New goal' })
      await user.type(within(form).getByTestId('goal-name'), 'Late')
      await user.type(within(form).getByTestId('goal-target'), '100')
      await user.clear(within(form).getByTestId('goal-deadline-year'))
      await user.type(within(form).getByTestId('goal-deadline-year'), '2025')
      await user.click(screen.getByTestId('goal-form-save'))

      expect(form).toHaveTextContent('The deadline cannot be before Jul 2026.')
      expect(usePlanningStore.getState().goals).toHaveLength(3)
    })

    it('creates a goal without a deadline', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByTestId('goals-new'))
      const form = screen.getByRole('dialog', { name: 'New goal' })
      await user.type(within(form).getByTestId('goal-name'), 'Someday')
      await user.type(within(form).getByTestId('goal-target'), '100')
      await user.click(within(form).getByTestId('goal-no-deadline'))
      expect(within(form).getByTestId('goal-deadline-year')).toBeDisabled()
      await user.click(screen.getByTestId('goal-form-save'))

      const created = usePlanningStore.getState().goals.find((g) => g.name === 'Someday')
      expect(created).toBeDefined()
      expect(created?.deadline).toBeUndefined()
    })

    it('edits a goal from its own values, keeping its colour', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByRole('button', { name: 'Edit Emergency fund' }))
      const form = screen.getByRole('dialog', { name: 'Edit goal' })
      const name = within(form).getByTestId('goal-name')
      expect(name).toHaveValue('Emergency fund')
      expect(within(form).getByTestId('goal-deadline-year')).toHaveValue('2026')

      await user.clear(name)
      await user.type(name, 'Rainy day')
      await user.click(screen.getByTestId('goal-form-save'))

      expect(goal('reserve')).toMatchObject({
        name: 'Rainy day',
        color: RESERVE.color,
        targetAmount: RESERVE.targetAmount,
        deadline: '2026-12',
      })
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe('Goal updated')
    })

    it('saves only what was changed, keeping what another tab changed meanwhile', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByRole('button', { name: 'Edit Emergency fund' }))
      usePlanningStore.getState().updateGoal(RESERVE.id, { targetAmount: 1 as Cents })
      const name = within(screen.getByRole('dialog')).getByTestId('goal-name')
      await user.clear(name)
      await user.type(name, 'Rainy day')
      await user.click(screen.getByTestId('goal-form-save'))

      expect(goal('reserve')).toMatchObject({ name: 'Rainy day', targetAmount: 1 })
    })

    it('renames an overdue goal without moving its deadline', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByRole('button', { name: 'Edit Language course' }))
      const name = within(screen.getByRole('dialog')).getByTestId('goal-name')
      await user.clear(name)
      await user.type(name, 'Spanish')
      await user.click(screen.getByTestId('goal-form-save'))

      expect(goal('course')).toMatchObject({ name: 'Spanish', deadline: '2026-05' })
    })

    it('opens on the deadline from "Change deadline"', async () => {
      const { user } = render(<GoalsScreen />)

      const course = screen.getByTestId('goal-card-course')
      await user.click(within(course).getByRole('button', { name: /change deadline/i }))

      expect(screen.getByTestId('goal-deadline-month')).toHaveFocus()
    })
  })

  it('offers to undo completing a goal', async () => {
    const { user } = render(<GoalsScreen />)

    await user.click(screen.getByRole('button', { name: /mark as done/i }))
    const toast = useToastStore.getState().toasts.at(-1)
    expect(toast?.message).toBe('“Language course” marked as done')

    toast?.action?.run()
    expect(goal('course')).toMatchObject({ status: 'active' })
    expect(goal('course')?.completedAt).toBeUndefined()

    function goal(id: string) {
      return usePlanningStore.getState().goals.find((g) => g.id === id)
    }
  })

  it('does nothing when the completed goal was deleted before its undo', async () => {
    const { user } = render(<GoalsScreen />)

    await user.click(screen.getByRole('button', { name: /mark as done/i }))
    const toast = useToastStore.getState().toasts.at(-1)
    await user.click(screen.getByTestId('goal-delete-course'))
    await user.click(screen.getByTestId('delete-goal-confirm'))

    expect(() => toast?.action?.run()).not.toThrow()
    expect(usePlanningStore.getState().goals.map((g) => g.id)).not.toContain('course')
  })
  describe('the contribution', () => {
    const copy = messagesFor('en').goals.contribution

    it('saves a confirmed entry for the goal, dated today, from a quick amount', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(
        within(screen.getByTestId('goal-card-reserve')).getByRole('button', { name: /^save$/i }),
      )
      const form = screen.getByRole('dialog', { name: 'Save for “Emergency fund”' })
      expect(form).toHaveTextContent('R$15,600.00 of R$24,000.00 · R$8,400.00 to go')
      expect(within(form).getByTestId('contribution-amount')).toHaveFocus()
      // 8,400 is missing: 100, 250 and 500, and nothing to complete above 2,000.
      expect(within(form).queryByTestId('contribution-complete')).not.toBeInTheDocument()

      await user.click(within(form).getByRole('button', { name: 'R$250.00' }))
      await user.type(within(form).getByTestId('contribution-location'), ' Savings account ')
      await user.click(screen.getByTestId('contribution-save'))

      const july = useLedgerStore.getState().savingsEntries[m('2026-07')] ?? []
      expect(july.at(-1)).toMatchObject({
        name: 'Emergency fund',
        goalId: 'reserve',
        amount: 25000,
        date: '2026-07-16',
        categoryId: 'objectives',
        confirmed: true,
        location: 'Savings account',
      })
      expect(july.at(-1)).not.toHaveProperty('yieldRate')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
        'R$250.00 saved into “Emergency fund” · Savings account',
      )
    })

    it('offers to complete what is missing when it is 2,000 or less', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(
        within(screen.getByTestId('goal-card-course')).getByRole('button', { name: /^save$/i }),
      )
      const complete = screen.getByTestId('contribution-complete')
      expect(complete).toHaveTextContent('Complete · R$1,800.00')
      await user.click(complete)
      expect(screen.getByTestId('contribution-amount')).toHaveValue('1,800.00')
    })

    it('starts on the last place and its yield, and suggests every place used', async () => {
      seed(
        [RESERVE],
        [
          makeSavingsEntry({
            id: 'old' as Uuid,
            goalId: RESERVE.id,
            date: '2026-03-12' as IsoDate,
            location: 'Treasury',
            yieldRate: '10.5% a year',
          }),
          makeSavingsEntry({
            id: 'new' as Uuid,
            goalId: RESERVE.id,
            date: '2026-06-05' as IsoDate,
            location: 'Savings account',
            yieldRate: '100% CDI',
          }),
        ],
      )
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByRole('button', { name: /^save$/i }))
      const form = screen.getByRole('dialog')
      expect(within(form).getByTestId('contribution-location')).toHaveValue('Savings account')
      expect(within(form).getByTestId('contribution-yield')).toHaveValue('100% CDI')
      const options = [...document.querySelectorAll('datalist option')].map(
        (option) => (option as HTMLOptionElement).value,
      )
      expect(options).toEqual(['Savings account', 'Treasury'])
    })

    it('saves nothing until there is an amount, and says why', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(
        within(screen.getByTestId('goal-card-reserve')).getByRole('button', { name: /^save$/i }),
      )
      await user.click(screen.getByTestId('contribution-save'))

      expect(screen.getByRole('dialog')).toHaveTextContent(copy.errors.amountRequired)
      expect(screen.getByTestId('contribution-amount')).toHaveFocus()
      expect(useLedgerStore.getState().savingsEntries[m('2026-07')]).toHaveLength(1)
    })

    it('saves nothing for a goal another tab deleted while the form was open', async () => {
      const { user } = render(<GoalsScreen />)
      await user.click(
        within(screen.getByTestId('goal-card-reserve')).getByRole('button', { name: /^save$/i }),
      )
      await user.click(screen.getByRole('button', { name: 'R$250.00' }))
      const before = useLedgerStore.getState().savingsEntries
      act(() => {
        usePlanningStore.setState({ goals: [] })
      })
      await user.click(screen.getByTestId('contribution-save'))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(useLedgerStore.getState().savingsEntries).toBe(before)
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
        messagesFor('en').staleWrite.message,
      )
    })

    it('opens from the list row too', async () => {
      const { user } = render(<GoalsScreen />)

      await user.click(screen.getByTestId('goals-view-list'))
      await user.click(screen.getByRole('button', { name: 'Save into Emergency fund' }))
      expect(screen.getByRole('dialog', { name: 'Save for “Emergency fund”' })).toBeInTheDocument()
    })
  })

  describe('the history', () => {
    const copy = messagesFor('en').goals.history

    function placed(
      goalId: string,
      amount: number,
      date: string,
      location?: string,
      yieldRate?: string,
    ) {
      next += 1
      return makeSavingsEntry({
        id: `savings-${next}` as Uuid,
        goalId: goalId as Uuid,
        month: m(date.slice(0, 7)),
        date: date as IsoDate,
        amount: cents(amount),
        confirmed: true,
        location,
        yieldRate,
      })
    }

    beforeEach(() => {
      seed(
        [RESERVE, { ...LAPTOP, status: 'completed' }, COURSE],
        [
          placed('reserve', 100000, '2026-07-05', 'Savings account', '100% CDI'),
          placed('reserve', 150000, '2026-06-05', 'Savings account'),
          placed('reserve', 180000, '2026-03-12', 'Treasury', '10.5% a year'),
          placed('reserve', 50000, '2026-02-01'),
          saved('reserve', 90000, '2026-09', false),
        ],
      )
    })

    it("opens through the screen's handler", async () => {
      const onOpenHistory = vi.fn()
      const { user } = render(<GoalsScreen onOpenHistory={onOpenHistory} />)

      await user.click(screen.getByRole('button', { name: 'History of Emergency fund' }))

      expect(onOpenHistory).toHaveBeenCalledWith('reserve')
    })

    it('adds the money up by place, then lists every movement, newest first', () => {
      render(<GoalsScreen historyGoalId="reserve" />)

      const dialog = screen.getByRole('dialog', { name: 'Movements · Emergency fund' })
      expect(dialog).toHaveTextContent('4 contributions · R$4,800.00 saved')
      const places = within(dialog).getAllByTestId('goal-history-place')
      expect(places.map((place) => place.textContent)).toEqual([
        'Savings accountYields 100% CDIR$2,500.00',
        'TreasuryYields 10.5% a yearR$1,800.00',
        `${copy.noPlace}R$500.00`,
      ])
      const movements = within(dialog).getAllByTestId('goal-history-movement')
      expect(movements).toHaveLength(4)
      expect(movements[0]).toHaveTextContent('Savings account · 100% CDI')
      expect(movements[0]).toHaveTextContent('+R$1,000.00')
      expect(movements[3]).toHaveTextContent(copy.noPlace)
      expect(within(dialog).queryByTestId('goal-history-reactivate')).not.toBeInTheDocument()
    })

    it('says so when nothing was saved yet, without a places section', () => {
      render(<GoalsScreen historyGoalId="course" />, { locale: 'pt-BR' })

      const dialog = screen.getByRole('dialog', { name: 'Movimentações · Language course' })
      expect(dialog).toHaveTextContent('nenhum aporte · R$ 0,00 guardado')
      expect(dialog).toHaveTextContent(messagesFor('pt-BR').goals.history.empty)
      expect(within(dialog).queryByTestId('goal-history-place')).not.toBeInTheDocument()
    })

    it("closes through the screen's handler", async () => {
      const onCloseHistory = vi.fn()
      const { user } = render(
        <GoalsScreen historyGoalId="reserve" onCloseHistory={onCloseHistory} />,
      )

      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))

      expect(onCloseHistory).toHaveBeenCalled()
    })

    it('reactivates a completed goal, says so, and closes', async () => {
      const onCloseHistory = vi.fn()
      const { user } = render(
        <GoalsScreen historyGoalId="laptop" onCloseHistory={onCloseHistory} />,
      )

      await user.click(screen.getByTestId('goal-history-reactivate'))

      expect(usePlanningStore.getState().goals.find((goal) => goal.id === 'laptop')?.status).toBe(
        'active',
      )
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
        '“New laptop” is back in progress',
      )
      expect(onCloseHistory).toHaveBeenCalled()
    })
  })
})
