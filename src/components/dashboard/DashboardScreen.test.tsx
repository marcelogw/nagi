import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CategoryId } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Month } from '@/domain/month'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from '@/domain/testing/fixtures'
import type { Cents } from '@/domain/money'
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
      cardBills: {},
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

  describe('the totals', () => {
    const cents = (value: number) => value as Cents
    const total = (name: string) => screen.getByTestId(`dashboard-total-${name}`)
    const figure = (name: string) => within(total(name)).getAllByRole('definition')[0]
    const change = (name: string) => within(total(name)).getAllByRole('definition')[1]

    beforeEach(() => {
      const june = m('2026-06')
      const july = m('2026-07')
      useLedgerStore.setState({
        recurrences: [],
        incomes: {
          [june]: [makeIncome({ month: june, amount: cents(500_000) })],
          [july]: [makeIncome({ month: july, amount: cents(700_000) })],
        },
        expenses: { [july]: [makeExpense({ month: july, amount: cents(450_000) })] },
        savingsEntries: { [june]: [makeSavingsEntry({ month: june, amount: cents(100_000) })] },
      })
    })
    afterEach(() => {
      useLedgerStore.setState({ incomes: {}, savingsEntries: {} })
    })

    it('adds up every month of the window, in whole units', async () => {
      await renderRoute('/dashboard')

      expect(within(total('income')).getByRole('term')).toHaveTextContent('Came in')
      expect(figure('income')).toHaveTextContent(/^R\$12,000$/)
      expect(figure('expenses')).toHaveTextContent(/^R\$4,500$/)
      expect(figure('savings')).toHaveTextContent(/^R\$1,000$/)
      expect(figure('net-balance')).toHaveTextContent(/^R\$6,500$/)
      expect(total('net-balance')).toHaveAttribute('data-attention', 'false')
    })

    it('follows the window', async () => {
      useLedgerStore.setState((state) => ({
        incomes: {
          ...state.incomes,
          [m('2026-02')]: [makeIncome({ month: m('2026-02'), amount: cents(300_000) })],
        },
      }))
      const { user } = await renderRoute('/dashboard')
      expect(total('income')).toHaveTextContent('R$15,000')

      await user.click(option('Two months'))
      await waitFor(() => expect(total('income')).toHaveTextContent('R$12,000'))
    })

    it('asks for attention only when what is left is below zero', async () => {
      const july = m('2026-07')
      const spend = (amount: number) =>
        useLedgerStore.setState({
          expenses: { [july]: [makeExpense({ month: july, amount: cents(amount) })] },
        })

      spend(1_100_000)
      const { unmount } = await renderRoute('/dashboard')
      expect(figure('net-balance')).toHaveTextContent(/^R\$0$/)
      expect(total('net-balance')).toHaveAttribute('data-attention', 'false')
      unmount()

      // Short by less than the figure shows: the sign is the cents', not the text's.
      spend(1_100_030)
      const cent = await renderRoute('/dashboard')
      expect(figure('net-balance')).toHaveTextContent(/^R\$0 just below zero$/)
      expect(total('net-balance')).toHaveAttribute('data-attention', 'true')
      cent.unmount()

      spend(1_300_000)
      await renderRoute('/dashboard')
      expect(total('net-balance')).toHaveTextContent('-R$2,000')
      expect(total('net-balance')).toHaveAttribute('data-attention', 'true')
    })

    it('says how the last month moved from the one before, whatever the window', async () => {
      await renderRoute('/dashboard')
      expect(change('income')).toHaveTextContent(/^\+40% vs\. previous month$/)
      // Nothing was spent in June, so there is no percent: the money is the change.
      expect(change('expenses')).toHaveTextContent(/^\+R\$4,500 vs\. previous month$/)
      expect(change('savings')).toHaveTextContent(/^-100% vs\. previous month$/)
      expect(change('net-balance')).toHaveTextContent(/^-38% vs\. previous month$/)
      const arrow = (name: string) => change(name)!.querySelector('svg')
      expect(arrow('income')).toHaveClass('lucide-trending-up')
      expect(arrow('savings')).toHaveClass('lucide-trending-down')
    })

    it('reads 0% with no arrow for no change, from zero to zero too', async () => {
      useLedgerStore.setState({
        recurrences: [makeRecurrence({ startMonth: m('2025-01') })],
        incomes: {},
        expenses: {},
        savingsEntries: {},
        cardBills: {},
      })
      await renderRoute('/dashboard')
      for (const name of ['income', 'expenses', 'savings', 'net-balance']) {
        expect(change(name)).toHaveTextContent(/^0% vs\. previous month$/)
        expect(change(name)!.querySelector('svg')).toBeNull()
      }
    })

    it.each([
      // An exact half, which the float reads as 14.499999999999998.
      [100_000, 114_500, '+15%', true],
      [100_000, 100_300, '0%', false],
      [0, 30, 'R$0', false],
    ])('from %i to %i cents reads %s', async (before, after, text, arrow) => {
      const [june, july] = [m('2026-06'), m('2026-07')]
      useLedgerStore.setState({
        incomes: {
          [june]: [makeIncome({ month: june, amount: cents(before) })],
          [july]: [makeIncome({ month: july, amount: cents(after) })],
        },
      })
      await renderRoute('/dashboard')
      expect(change('income')?.textContent).toBe(`${text} vs. previous month`)
      expect(change('income')!.querySelector('svg') !== null).toBe(arrow)
    })

    it('says nothing of a change with one month alone', async () => {
      useLedgerStore.setState({ recurrences: [makeRecurrence({ startMonth: m('2026-07') })] })
      useLedgerStore.setState({ incomes: {}, expenses: {}, savingsEntries: {} })
      await renderRoute('/dashboard')
      expect(change('expenses')).toBeUndefined()
    })

    it('keeps a badge in its tile’s colours whichever way it went, and off the amber', async () => {
      const july = m('2026-07')
      const { unmount } = await renderRoute('/dashboard')
      const badge = (name: string) => change(name)!.firstElementChild
      expect(badge('savings')).toHaveClass('bg-primary-tint', 'text-primary-text')
      expect(badge('expenses')).toHaveClass('bg-surface-muted', 'text-foreground-muted')
      expect(badge('net-balance')).toHaveClass('bg-success-tint', 'text-success-text')
      unmount()

      useLedgerStore.setState({
        expenses: { [july]: [makeExpense({ month: july, amount: cents(1_300_000) })] },
      })
      await renderRoute('/dashboard')
      expect(total('net-balance')).toHaveAttribute('data-attention', 'true')
      expect(change('net-balance')).toHaveTextContent('-250% vs. previous month')
      expect(badge('net-balance')?.className).not.toMatch(/bg-|text-success/)
    })

    it('leaves a window with no entries to its empty state', async () => {
      useLedgerStore.setState({
        incomes: { [m('2026-02')]: [makeIncome({ month: m('2026-02') })] },
        expenses: {},
        savingsEntries: {},
        cardBills: {},
      })
      await renderRoute('/dashboard?window=quarter')
      expect(screen.getByTestId('dashboard-empty')).toBeInTheDocument()
      expect(screen.queryByTestId('dashboard-totals')).not.toBeInTheDocument()
    })
  })

  describe('the monthly bars', () => {
    const cents = (value: number) => value as Cents
    const june = m('2026-06')
    const july = m('2026-07')
    const table = () => screen.getByRole('table', { name: 'Income, expenses and savings' })
    const cells = () =>
      within(table())
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent))
    /** Where a bar starts and ends, down from the top of the plot. */
    const ends = (id: string) =>
      screen.getAllByTestId(`monthly-bar-${id}`).map((bar) => {
        const [, zero, , end] = /^M\S+ (\S+)V(\S+)Q\S+ (\S+) /.exec(bar.getAttribute('d')!)!
        return [Number(zero), Number(end)]
      })

    beforeEach(() => {
      useLedgerStore.setState({
        recurrences: [],
        incomes: { [june]: [makeIncome({ month: june, amount: cents(800_000) })] },
        expenses: {
          [june]: [makeExpense({ month: june, amount: cents(400_000) })],
          [july]: [makeExpense({ month: july, amount: cents(200_000) })],
        },
        savingsEntries: { [june]: [makeSavingsEntry({ month: june, amount: cents(100_050) })] },
      })
    })
    afterEach(() => {
      useLedgerStore.setState({ incomes: {}, savingsEntries: {} })
    })

    it('says every bar in a table, months in full and amounts to the cent', async () => {
      await renderRoute('/dashboard')
      expect(cells()).toEqual([
        ['Month', 'Came in', 'Spent', 'Saved', 'Saved + left over'],
        ['June 2026', 'R$8,000.00', 'R$4,000.00', 'R$1,000.50', 'R$4,000.00'],
        ['July 2026', 'R$0.00', 'R$2,000.00', 'R$0.00', '-R$2,000.00'],
      ])
      expect(screen.getByText('Month by month · 2 months')).toBeInTheDocument()
    })

    it('draws up from zero, and down from it for a month that spent more than came in', async () => {
      await renderRoute('/dashboard')
      const [juneIncome] = ends('income')
      const [juneUnspent, julyUnspent] = ends('unspent')
      const zero = juneIncome![0]!
      expect(juneIncome![1]).toBeLessThan(juneUnspent![1]!)
      expect(juneUnspent![1]).toBeLessThan(zero)
      expect(julyUnspent![0]).toBe(zero)
      expect(julyUnspent![1]).toBeGreaterThan(zero)
      // As far below as half of June's is above.
      expect(julyUnspent![1]! - zero).toBeCloseTo((zero - juneUnspent![1]!) / 2)
      // Nothing came in, and the bar still shows where it would be.
      expect(ends('income')[1]).toEqual([zero, zero - 1])
    })

    it('labels the axis from the top down, each amount on its grid line', async () => {
      await renderRoute('/dashboard')
      const card = screen.getByTestId('monthly-bars')
      const ticks = [...card.querySelectorAll('.flex-col-reverse > span')]
      expect(ticks.map((tick) => tick.textContent)).toEqual([
        '-2.5K',
        '0',
        '2.5K',
        '5K',
        '7.5K',
        '10K',
      ])

      const lines = [...card.querySelectorAll('line')]
      const heights = lines.map((line) => Number(line.getAttribute('y1')))
      const step = heights[0]! / (ticks.length - 1)
      heights.forEach((y, index) => expect(y).toBeCloseTo(heights[0]! - index * step))
      expect(step).toBeGreaterThan(0)
      // Zero, and only zero, stands out: there is something under it.
      expect(lines.map((line) => line.classList.contains('stroke-border-strong'))).toEqual(
        ticks.map((tick) => tick.textContent === '0'),
      )
      // The bars grow out of that same line.
      const [zero] = ends('income')[0]!
      expect(heights[1]).toBeCloseTo(zero!)
      const drawn = screen.getAllByTestId('monthly-bar-income')[0]!.parentElement!
      expect(drawn.style.transformOrigin).toContain(`${zero}px`)
      expect(drawn).toHaveClass('motion-reduce:animate-none')
    })

    it('keeps the drawing from a screen reader, and expenses out of red', async () => {
      await renderRoute('/dashboard')
      const card = screen.getByTestId('monthly-bars')
      expect(within(card).queryByRole('list')).not.toBeInTheDocument()
      expect(card.querySelector('ul')).toHaveAttribute('aria-hidden', 'true')
      const bar = screen.getAllByTestId('monthly-bar-expenses')[0]!
      expect(bar.closest('[aria-hidden="true"]')).not.toBeNull()
      expect(bar).toHaveClass('fill-expense-strong')
    })

    it('always names the last month, with an odd number of them too', async () => {
      useLedgerStore.setState({
        recurrences: [makeRecurrence({ startMonth: m('2025-11') })],
        incomes: {},
        expenses: {},
        savingsEntries: {},
        cardBills: {},
      })
      await renderRoute('/dashboard?window=year')
      const names = [...screen.getByTestId('monthly-bars').querySelectorAll('span.capitalize')]
      expect(names).toHaveLength(9)
      expect(names.at(-1)).not.toHaveClass('invisible')
      expect(names.at(-2)).toHaveClass('invisible')
      expect(names[0]).not.toHaveClass('invisible')
    })

    it('gives a pointer the amount of the bar it is on', async () => {
      await renderRoute('/dashboard')
      expect(screen.getAllByTestId('monthly-bar-savings')[0]).toHaveTextContent('Saved: R$1,000.50')
    })

    it('names every month up to six, and hides every other name on a phone past that', async () => {
      useLedgerStore.setState({ recurrences: [makeRecurrence({ startMonth: m('2025-01') })] })
      const { user } = await renderRoute('/dashboard')
      const name = (text: string) =>
        within(screen.getByTestId('monthly-bars')).getByText(text, { selector: 'span' })
      expect(name('Jun')).not.toHaveClass('invisible')

      await user.click(option('Year'))
      await waitFor(() => expect(name('Jun')).toHaveClass('invisible', 'wide:visible'))
      expect(name('Jul')).not.toHaveClass('invisible')
    })
  })

  describe('the two lines', () => {
    const cents = (value: number) => value as Cents
    const [may, june, july] = [m('2026-05'), m('2026-06'), m('2026-07')]
    const card = () => screen.getByTestId('savings-lines')
    const points = (id: string) =>
      screen
        .getByTestId(`savings-line-${id}`)
        .getAttribute('points')!
        .split(' ')
        .map((point) => point.split(',').map(Number))

    beforeEach(() => {
      useLedgerStore.setState({
        recurrences: [],
        incomes: {
          [may]: [makeIncome({ month: may, amount: cents(500_000) })],
          [june]: [makeIncome({ month: june, amount: cents(400_000) })],
        },
        expenses: { [july]: [makeExpense({ month: july, amount: cents(200_000) })] },
        savingsEntries: { [may]: [makeSavingsEntry({ month: may, amount: cents(100_050) })] },
      })
    })
    afterEach(() => {
      useLedgerStore.setState({ incomes: {}, savingsEntries: {} })
    })

    it('says both lines in a table, to the cent', async () => {
      await renderRoute('/dashboard')
      const table = screen.getByRole('table', { name: 'Saved and left over in the period' })
      expect(
        within(table)
          .getAllByRole('row')
          .map((row) => [...row.children].map((cell) => cell.textContent)),
      ).toEqual([
        ['Month', 'Saved', 'Left over'],
        ['May 2026', 'R$1,000.50', 'R$3,999.50'],
        ['June 2026', 'R$0.00', 'R$4,000.00'],
        ['July 2026', 'R$0.00', '-R$2,000.00'],
      ])
      expect(screen.getByTestId('savings-line-savings').closest('[aria-hidden="true"]')).not.toBe(
        null,
      )
    })

    it('spreads the months from edge to edge, and crosses zero when Sobrou does', async () => {
      await renderRoute('/dashboard')
      // The axis runs from -2K to 4K, so zero is two thirds of the way down.
      const saved = points('savings')
      const leftOver = points('netBalance')
      expect(saved.map(([x]) => x)).toEqual([0, 50, 100])
      expect(saved[1]![1]).toBeCloseTo(200 / 3)
      expect(leftOver[1]![1]).toBeCloseTo(0)
      expect(leftOver[2]![1]).toBeCloseTo(100)

      const strong = [...card().querySelectorAll('line.stroke-border-strong')]
      expect(strong.map((line) => line.getAttribute('y2'))).toEqual([
        expect.stringMatching(/^66\.6/),
        '100%',
      ])
    })

    it('tells the two lines apart by a dash as well as by hue, in the legend too', async () => {
      await renderRoute('/dashboard')
      const dash = (element: Element) => element.getAttribute('stroke-dasharray')
      expect(dash(screen.getByTestId('savings-line-savings'))).toBeNull()
      const leftOver = dash(screen.getByTestId('savings-line-netBalance'))
      expect(leftOver).not.toBeNull()

      const legend = [...card().querySelectorAll('li')].map((item) => [
        item.textContent,
        dash(item.querySelector('line')!),
      ])
      expect(legend).toEqual([
        ['Saved', null],
        ['Left over', leftOver],
      ])
    })

    it('marks each month with a hollow dot and the last with a larger, filled one', async () => {
      await renderRoute('/dashboard')
      const dots = screen.getAllByTestId('savings-dot-netBalance')
      expect(dots.map((dot) => dot.getAttribute('r'))).toEqual(['2.5', '2.5', '4'])
      expect(dots[0]).toHaveClass('stroke-success', 'fill-surface')
      expect(dots[2]).toHaveClass('stroke-success', 'fill-success')
      expect(dots[2]).not.toHaveClass('fill-surface')
    })

    it('gives a pointer both amounts of the month it is on', async () => {
      await renderRoute('/dashboard')
      const months = screen.getAllByTestId('savings-lines-month')
      expect(months).toHaveLength(3)
      expect(months[2]!.textContent).toBe('July 2026\nSaved: R$0.00\nLeft over: -R$2,000.00')
    })

    it('draws one month alone as two dots in the middle', async () => {
      useLedgerStore.setState({ incomes: {}, savingsEntries: {} })
      await renderRoute('/dashboard')
      const dots = card().querySelectorAll('[data-testid^="savings-dot-"]')
      expect([...dots].map((dot) => dot.getAttribute('cx'))).toEqual(['50%', '50%'])
      expect(card().textContent).not.toContain('NaN')
    })
  })

  describe('the donut', () => {
    const cents = (value: number) => value as Cents
    const [june, july] = [m('2026-06'), m('2026-07')]
    const spent = (month: Month, categoryId: string, amount: number) =>
      makeExpense({
        id: `${month}-${categoryId}` as Uuid,
        month,
        amount: cents(amount),
        categoryId: categoryId as CategoryId,
      })
    const card = () => screen.getByTestId('spending-donut')
    const lines = () => screen.getAllByTestId('spending-donut-line').map((line) => line.textContent)
    const slices = () => screen.getAllByTestId('spending-donut-slice')
    const total = () => screen.getByTestId('spending-donut-total')

    beforeEach(() => {
      useLedgerStore.setState({
        recurrences: [],
        expenses: {
          [june]: [spent(june, 'housing', 500_000)],
          [july]: [spent(july, 'housing', 100_000), spent(july, 'groceries', 200_000)],
        },
      })
    })

    it('lists what the window spent, largest first, with each share', async () => {
      await renderRoute('/dashboard')
      expect(
        screen.getByRole('heading', { level: 3, name: 'Spending distribution' }),
      ).toBeInTheDocument()
      expect(card()).toHaveTextContent('Jun–Jul 2026 · by category')
      expect(lines()).toEqual(['Housing R$6,000 75%', 'Groceries R$2,000 25%'])
      expect(total()).toHaveTextContent('R$8,000 total')
    })

    it('switches to the average month, where the shares stay', async () => {
      const { user } = await renderRoute('/dashboard')
      expect(option('Total')).toBeChecked()
      await user.click(option('Average'))
      expect(lines()).toEqual(['Housing R$3,000 75%', 'Groceries R$1,000 25%'])
      expect(total()).toHaveTextContent('R$4,000 per month')
    })

    it('draws the slices in the list order, each where the last one ended, with a gap', async () => {
      await renderRoute('/dashboard')
      const around = 2 * Math.PI * 52
      const [first, second] = slices().map((slice) => ({
        drawn: Number(slice.getAttribute('stroke-dasharray')!.split(' ')[0]),
        start: -Number(slice.getAttribute('stroke-dashoffset')),
      }))
      expect(first!.start).toBeCloseTo(0)
      expect(first!.drawn).toBeCloseTo(around * 0.75 - 2)
      expect(second!.start).toBeCloseTo(around * 0.75)
      expect(second!.drawn).toBeCloseTo(around * 0.25 - 2)
      expect(slices()[0]!.style.stroke).not.toBe('')
      expect(slices()[0]!.style.stroke).not.toBe(slices()[1]!.style.stroke)
    })

    it('still draws a slice for a share smaller than the gap', async () => {
      useLedgerStore.setState({
        expenses: { [july]: [spent(july, 'housing', 10_000_000), spent(july, 'food', 100)] },
      })
      await renderRoute('/dashboard')
      expect(lines()[1]).toBe('Food R$1 0%')
      expect(slices()[1]!.getAttribute('stroke-dasharray')).toMatch(/^0\.5 /)
    })

    it('closes the ring for one line alone', async () => {
      useLedgerStore.setState({ expenses: { [july]: [spent(july, 'housing', 100_000)] } })
      await renderRoute('/dashboard')
      expect(slices()).toHaveLength(1)
      expect(slices()[0]!.getAttribute('stroke-dasharray')).toMatch(/ 0$/)
    })

    it('gives installments and the rest a line, in neutral colours', async () => {
      const ids = ['housing', 'groceries', 'food', 'transport', 'health', 'leisure', 'education']
      useLedgerStore.setState({
        expenses: { [july]: ids.map((id, index) => spent(july, id, 100_000 - index * 10_000)) },
      })
      usePlanningStore.setState({
        installments: [
          makeInstallment({
            startMonth: july,
            totalInstallments: 2,
            amountPerInstallment: cents(200_000),
          }),
        ],
      })
      await renderRoute('/dashboard')
      expect(lines()).toHaveLength(7)
      expect(lines()[0]).toMatch(/^Installments R\$2,000/)
      expect(lines().at(-1)).toMatch(/^Others R\$900/)
      expect(slices()[0]).toHaveClass('stroke-expense-strong')
      expect(slices().at(-1)).toHaveClass('stroke-foreground-subtle')
      expect(slices()[0]!.style.stroke).toBe('')
    })

    it('is not there with nothing spent, and the lines take the row', async () => {
      useLedgerStore.setState({
        expenses: {},
        incomes: { [july]: [makeIncome({ month: july, amount: cents(100_000) })] },
      })
      await renderRoute('/dashboard')
      expect(screen.queryByTestId('spending-donut')).not.toBeInTheDocument()
      expect(screen.getByTestId('savings-lines').parentElement).not.toHaveClass('rail:grid-cols-2')
      useLedgerStore.setState({ incomes: {} })
    })
  })

  it('reads in Portuguese', async () => {
    await renderRoute('/dashboard', { locale: 'pt-BR' })
    expect(screen.getByRole('heading', { level: 2, name: 'Painel' })).toBeInTheDocument()
    expect(subtitle()).toHaveTextContent('Como seus meses vêm evoluindo · fev–jul 2026')
    expect(option('Semestre')).toBeChecked()
    expect(
      within(screen.getByTestId('dashboard-totals'))
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Entrou', 'Saiu', 'Guardou', 'Sobrou'])
    expect(screen.getByTestId('dashboard-total-expenses')).toHaveTextContent('0% vs. mês anterior')
    const bars = screen.getByRole('table', { name: 'Renda, despesa e guardou' })
    expect(within(bars).getByRole('columnheader', { name: 'Guardou + sobrou' })).toBeInTheDocument()
    expect(within(bars).getByRole('rowheader', { name: 'julho de 2026' })).toBeInTheDocument()
    expect(screen.getByText('Comparação mês a mês · 6 meses')).toBeInTheDocument()
    const lines = screen.getByRole('table', { name: 'Guardou e sobrou no período' })
    expect(within(lines).getByRole('columnheader', { name: 'Sobrou' })).toBeInTheDocument()
    const donut = screen.getByTestId('spending-donut')
    expect(donut).toHaveTextContent('Distribuição das despesas')
    expect(donut).toHaveTextContent('fev–jul 2026 · por categoria')
    expect(within(donut).getByRole('radio', { name: 'Acumulado' })).toBeChecked()
  })
})
