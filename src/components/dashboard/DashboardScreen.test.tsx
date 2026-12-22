import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Month } from '@/domain/month'
import { makeExpense, makeInstallment, makeRecurrence } from '@/domain/testing/fixtures'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { renderRoute, screen, waitFor, within } from '@/test/render'

const m = (value: string) => value as Month

const subtitle = () => screen.getByTestId('dashboard-subtitle')
const option = (name: string) => screen.getByRole('radio', { name })

describe('/dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 16))
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      recurrences: [makeRecurrence({ startMonth: m('2025-01') })],
      horizon: m('2026-12'),
    })
    usePlanningStore.setState({ installments: [], goals: [] })
  })
  afterEach(() => {
    vi.useRealTimers()
    useLedgerStore.setState({ expenses: {}, recurrences: [] })
    usePlanningStore.setState({ installments: [] })
  })

  it('opens on the half-year ending this month, shortest window first', async () => {
    await renderRoute('/dashboard')

    const group = screen.getByRole('radiogroup', { name: 'Months to compare' })
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => (radio as HTMLInputElement).value),
    ).toEqual(['two-months', 'quarter', 'half-year', 'year'])
    expect(option('Half-year')).toBeChecked()
    expect(subtitle()).toHaveTextContent('How your months have been going · Feb–Jul 2026')
    expect(screen.queryByTestId('dashboard-empty')).not.toBeInTheDocument()
  })

  it('reads the window from the URL, and falls back from one it does not know', async () => {
    const { unmount } = await renderRoute('/dashboard?window=year')
    expect(option('Year')).toBeChecked()
    expect(subtitle()).toHaveTextContent('Aug 2025–Jul 2026')
    unmount()

    await renderRoute('/dashboard?window=decade')
    expect(option('Half-year')).toBeChecked()
  })

  it('writes the chosen window to the URL without adding a history entry', async () => {
    const { user, router } = await renderRoute('/dashboard')
    const entries = router.history.length

    await user.click(option('Quarter'))

    await waitFor(() => expect(router.state.location.search).toEqual({ window: 'quarter' }))
    expect(option('Quarter')).toBeChecked()
    expect(subtitle()).toHaveTextContent('May–Jul 2026')
    expect(router.history.length).toBe(entries)
  })

  it('names only the months there is data for', async () => {
    useLedgerStore.setState({ recurrences: [makeRecurrence({ startMonth: m('2026-06') })] })
    await renderRoute('/dashboard?window=year')
    expect(subtitle()).toHaveTextContent('Jun–Jul 2026')
  })

  it('with nothing recorded, shows the empty state alone, leading to this month', async () => {
    useLedgerStore.setState({ recurrences: [] })
    const { user, router } = await renderRoute('/dashboard')

    expect(screen.getByRole('heading', { name: 'No months to compare yet' })).toBeInTheDocument()
    expect(screen.queryByTestId('dashboard-window')).not.toBeInTheDocument()
    expect(subtitle()).toHaveTextContent(/^How your months have been going\.$/)

    await user.click(screen.getByRole('link', { name: 'Go to July' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/months/2026-07'))
  })

  it('counts entries that only start later as nothing to compare', async () => {
    useLedgerStore.setState({ recurrences: [] })
    usePlanningStore.setState({ installments: [makeInstallment({ startMonth: m('2026-08') })] })
    await renderRoute('/dashboard')
    expect(screen.getByRole('heading', { name: 'No months to compare yet' })).toBeInTheDocument()
  })

  it('with entries only before the window, says so and keeps the control', async () => {
    useLedgerStore.setState({
      recurrences: [],
      expenses: { [m('2026-03')]: [makeExpense({ month: m('2026-03') })] },
    })
    const { user } = await renderRoute('/dashboard?window=quarter')

    expect(screen.getByTestId('dashboard-empty')).toHaveTextContent(
      'You have no entries in these months.',
    )
    await user.click(option('Half-year'))
    await waitFor(() => expect(screen.queryByTestId('dashboard-empty')).not.toBeInTheDocument())
  })

  it('reads in Portuguese', async () => {
    await renderRoute('/dashboard', { locale: 'pt-BR' })
    expect(screen.getByRole('heading', { level: 2, name: 'Painel' })).toBeInTheDocument()
    expect(subtitle()).toHaveTextContent('Como seus meses vêm evoluindo · fev–jul 2026')
    expect(option('Semestre')).toBeChecked()
  })
})
