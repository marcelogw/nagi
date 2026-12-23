import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { CardId, CategoryId, HexColor, Recurrence } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { IsoDate } from '@/domain/date'
import type { Month } from '@/domain/month'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from '@/domain/testing/fixtures'
import { render, screen, within } from '@/test/render'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { MonthlyViewScreen } from './MonthlyViewScreen'

const m = (value: string) => value as Month
const DECEMBER = m('2026-12')
const cat = (id: string) => id as CategoryId
const NUBANK = 'nubank' as CardId
const NUBANK_CARD = {
  id: NUBANK,
  name: 'Nubank',
  color: 'oklch(0.62 0.10 250)' as HexColor,
  limit: null,
  order: 0,
}

const RENT: Recurrence = makeRecurrence({
  id: 'rent' as Uuid,
  startMonth: m('2026-07'),
  template: { name: 'Rent', day: 5, amount: 240000 as Cents, categoryId: cat('housing') },
  exceptions: {
    [m('2026-10')]: { override: { amount: 255000 as Cents } },
    [m('2026-11')]: { skip: true },
  },
})

function expense(id: string, name: string, amount: number, categoryId: string, day = '10') {
  return makeExpense({
    id: id as Uuid,
    month: DECEMBER,
    date: `2026-12-${day}` as IsoDate,
    name,
    amount: amount as Cents,
    categoryId: cat(categoryId),
  })
}

function saved(id: string, name: string, amount: number, categoryId: string, extra = {}) {
  return makeSavingsEntry({
    id: id as Uuid,
    month: DECEMBER,
    date: '2026-12-12' as IsoDate,
    name,
    amount: amount as Cents,
    categoryId: cat(categoryId),
    ...extra,
  })
}

const ledger = () => useLedgerStore.getState()
const noop = () => {}

describe('MonthlyViewScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0))
    useSettingsStore.setState({ currency: 'BRL' })
    useCatalogStore.setState({ categories: [...DEFAULT_CATEGORIES], creditCards: [] })
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: m('2027-12'),
    })
    usePlanningStore.setState({ installments: [], goals: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the empty state, naming the month, when nothing was entered', () => {
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

    const empty = screen.getByTestId('monthly-view-empty')
    expect(within(empty).getByRole('heading')).toHaveTextContent('Dezembro ainda está vazio')
    expect(within(empty).getByRole('button', { name: 'Novo lançamento' })).toBeInTheDocument()
    expect(screen.queryByTestId('monthly-view-income')).toBeNull()
  })

  it('says a column is empty when only the other one has entries', () => {
    useLedgerStore.setState({
      expenses: { [DECEMBER]: [expense('e1', 'Groceries', 51230, 'groceries')] },
    })
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

    expect(screen.queryByTestId('monthly-view-empty')).toBeNull()
    const income = screen.getByTestId('monthly-view-income-empty')
    expect(within(income).getByRole('heading')).toHaveTextContent('Nenhuma entrada neste mês')
    expect(screen.queryByTestId('monthly-view-expense-empty')).toBeNull()
    expect(screen.getByTestId('monthly-view-expense')).toHaveTextContent('Groceries')
  })

  it('says the expense column is empty when only income was entered', () => {
    useLedgerStore.setState({
      incomes: {
        [DECEMBER]: [
          makeIncome({
            id: 'i1' as Uuid,
            month: DECEMBER,
            date: '2026-12-05' as IsoDate,
            name: 'Salary',
            amount: 850000 as Cents,
            categoryId: cat('salary'),
          }),
        ],
      },
    })
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const expenses = screen.getByTestId('monthly-view-expense-empty')
    expect(within(expenses).getByRole('heading')).toHaveTextContent('No expenses this month')
    expect(screen.queryByTestId('monthly-view-income-empty')).toBeNull()
  })

  describe('the month summary', () => {
    it('sums every row of the month, a rule’s and an installment’s included', () => {
      useLedgerStore.setState({
        incomes: {
          [DECEMBER]: [
            makeIncome({
              id: 'i1' as Uuid,
              month: DECEMBER,
              date: '2026-12-05' as IsoDate,
              amount: 940000 as Cents,
              categoryId: cat('salary'),
            }),
          ],
        },
        expenses: { [DECEMBER]: [expense('e1', 'Groceries', 146000, 'groceries')] },
        savingsEntries: {
          [DECEMBER]: [
            saved('s1', 'Reserve', 150000, 'objectives'),
            saved('s2', 'Trip', 50000, 'objectives', { confirmed: false }),
          ],
        },
        recurrences: [RENT],
      })
      usePlanningStore.setState({
        installments: [
          makeInstallment({
            cardId: NUBANK,
            startMonth: m('2026-10'),
            amountPerInstallment: 20000 as Cents,
          }),
        ],
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      const summary = screen.getByTestId('month-summary')
      expect(within(summary).getByRole('heading')).toHaveTextContent('Month summary')
      expect(screen.getByTestId('month-summary-income')).toHaveTextContent('Came inR$9,400.00')
      // 1,460 groceries + 2,400 rent (the rule) + 200 laptop (instalment 3/12).
      expect(screen.getByTestId('month-summary-expenses')).toHaveTextContent('R$4,060.00')
      // Forecast and confirmed alike, as the Guardou column lists them.
      expect(screen.getByTestId('month-summary-savings')).toHaveTextContent('R$2,000.00')
      const balance = screen.getByTestId('month-summary-net-balance')
      expect(balance).toHaveTextContent('Left overR$3,340.00')
      expect(balance).toHaveAttribute('data-sign', 'positive')
    })

    it('turns Sobrou amber, with the alert icon, when the month spent and saved more than came in', () => {
      useLedgerStore.setState({
        expenses: { [DECEMBER]: [expense('e1', 'Groceries', 51230, 'groceries')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      const balance = screen.getByTestId('month-summary-net-balance')
      expect(balance).toHaveTextContent('Sobrou')
      expect(balance).toHaveTextContent('512,30')
      expect(balance).toHaveAttribute('data-sign', 'negative')
      expect(balance).toHaveClass('bg-warning', 'text-warning-foreground')
      const alertIcon = balance.querySelector('.lucide-circle-alert')
      expect(alertIcon).toBeInTheDocument()
      // Shown at every width, unlike the teal case's check.
      expect(alertIcon).not.toHaveClass('hidden')
    })

    it('keeps Sobrou teal at exactly zero, with no minus', () => {
      useLedgerStore.setState({
        incomes: {
          [DECEMBER]: [
            makeIncome({
              id: 'i1' as Uuid,
              month: DECEMBER,
              date: '2026-12-05' as IsoDate,
              amount: 51230 as Cents,
              categoryId: cat('salary'),
            }),
          ],
        },
        expenses: { [DECEMBER]: [expense('e1', 'Groceries', 51230, 'groceries')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      const balance = screen.getByTestId('month-summary-net-balance')
      expect(balance).toHaveTextContent(/^Left overR\$0\.00$/)
      expect(balance).toHaveAttribute('data-sign', 'positive')
      expect(balance).toHaveClass('bg-success-tint')
      expect(balance.querySelector('.lucide-circle-alert')).toBeNull()
    })

    it('is left out of an empty month, which the empty state takes whole', () => {
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      expect(screen.queryByTestId('month-summary')).toBeNull()
    })
  })

  describe('where the money went', () => {
    const bars = () => screen.getAllByTestId('spending-bar')

    it('ranks categories and one installments line, each with its name and amount', () => {
      useLedgerStore.setState({
        expenses: {
          [DECEMBER]: [
            expense('e1', 'Market', 60000, 'groceries'),
            expense('e2', 'Stray', 10000, 'other-expense'),
          ],
        },
        recurrences: [RENT],
      })
      usePlanningStore.setState({
        installments: [
          makeInstallment({
            cardId: NUBANK,
            categoryId: cat('electronics'),
            startMonth: m('2026-10'),
            amountPerInstallment: 120000 as Cents,
          }),
        ],
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      const card = screen.getByRole('region', { name: 'Para onde foi o dinheiro' })
      expect(card).toHaveTextContent('Saídas por categoria · Dezembro')
      expect(bars().map((bar) => bar.textContent?.replace(/\s/g, ' '))).toEqual([
        'MoradiaR$ 2.400,00',
        'ParcelasR$ 1.200,00',
        'MercadoR$ 600,00',
        'Outras despesasR$ 100,00',
      ])
      const fills = bars().map((bar) => bar.querySelector<HTMLElement>('.bg-expense-strong')!)
      expect(fills[1]!.style.width).toBe('50%')
      // A category paints its own colour; installments and the system category stay slate.
      const colorOf = (id: string) => DEFAULT_CATEGORIES.find((c) => c.id === id)!.color
      const painted = (color: string) => {
        const probe = document.createElement('div')
        probe.style.backgroundColor = color
        return probe.style.backgroundColor
      }
      expect(painted(colorOf('housing'))).not.toBe('')
      expect(fills.map((fill) => fill.style.backgroundColor)).toEqual([
        painted(colorOf('housing')),
        '',
        painted(colorOf('groceries')),
        '',
      ])
      expect(within(card).queryByRole('button')).toBeNull()
    })

    it('shows five lines, then all of them in place, keeping focus in the list', async () => {
      const ids = ['housing', 'utilities', 'food', 'transport', 'health', 'leisure']
      useLedgerStore.setState({
        expenses: { [DECEMBER]: ids.map((id, i) => expense(id, id, 1000 * (i + 1), id)) },
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      const card = screen.getByTestId('spending-breakdown')
      expect(bars()).toHaveLength(5)
      await user.click(within(card).getByRole('button', { name: 'See all 6 →' }))
      expect(bars()).toHaveLength(6)
      expect(within(card).queryByRole('button')).toBeNull()
      expect(within(card).getByRole('list')).toHaveFocus()
    })

    it('is left out of a month that spent nothing', () => {
      useLedgerStore.setState({
        expenses: { [DECEMBER]: [expense('e1', 'Free', 0, 'groceries')] },
        savingsEntries: { [DECEMBER]: [saved('s1', 'Viagem', 50000, 'objectives')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      expect(screen.getByTestId('month-summary')).toBeInTheDocument()
      expect(screen.queryByTestId('spending-breakdown')).toBeNull()
    })
  })

  describe('the Guardou column', () => {
    it('makes a month holding only savings not empty, its rows under Guardou', () => {
      useLedgerStore.setState({
        savingsEntries: { [DECEMBER]: [saved('s1', 'Viagem', 50000, 'objectives')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      expect(screen.queryByTestId('monthly-view-empty')).toBeNull()
      const column = screen.getByTestId('monthly-view-savings')
      expect(within(column).getByRole('heading', { level: 3 })).toHaveTextContent('Guardou')
      expect(column).toHaveTextContent('Viagem')
      expect(screen.getByTestId('monthly-view-income-empty')).toBeInTheDocument()
      expect(screen.getByTestId('monthly-view-expense-empty')).toBeInTheDocument()
      expect(screen.getByTestId('entry-new-fab')).toBeInTheDocument()
    })

    it('comes after Despesas in the reading order, as the columns stack on a phone', () => {
      useLedgerStore.setState({
        savingsEntries: { [DECEMBER]: [saved('s1', 'Viagem', 50000, 'objectives')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      const columns = screen
        .getAllByTestId(/^monthly-view-(income|expense|savings)$/)
        .map((column) => column.dataset.testid)
      expect(columns).toEqual([
        'monthly-view-income',
        'monthly-view-expense',
        'monthly-view-savings',
      ])
    })

    it('says nothing was saved when the month has other entries but no savings', () => {
      useLedgerStore.setState({
        expenses: { [DECEMBER]: [expense('e1', 'Groceries', 51230, 'groceries')] },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      const empty = screen.getByTestId('monthly-view-savings-empty')
      expect(within(empty).getByRole('heading')).toHaveTextContent('Nada guardado neste mês')
    })

    it('groups savings by category, in the catalogue’s order, with each group’s total', () => {
      useLedgerStore.setState({
        savingsEntries: {
          [DECEMBER]: [
            saved('s1', 'Tesouro Selic', 50000, 'investments'),
            saved('s2', 'Emergência', 150000, 'reserve'),
            saved('s3', 'Reforço', 20000, 'reserve'),
          ],
        },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      const column = screen.getByTestId('monthly-view-savings')
      const groups = within(column).getAllByTestId(/^month-group-/)
      expect(groups.map((group) => group.dataset.testid)).toEqual([
        'month-group-reserve',
        'month-group-investments',
      ])
      expect(groups[0]).toHaveTextContent(/Reserva\s*\(2\)\s*R\$\s?1\.700,00/)
    })

    it('names where the money was left when the entry says, else its category, in the primary’s tone', () => {
      useLedgerStore.setState({
        savingsEntries: {
          [DECEMBER]: [
            saved('s1', 'Viagem', 50000, 'objectives', { location: 'Conta Nubank' }),
            saved('s2', 'Reserva extra', 20000, 'reserve'),
          ],
        },
      })
      render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

      const column = screen.getByTestId('monthly-view-savings')
      expect(column).toHaveTextContent('12 dez · Conta Nubank')
      expect(column).toHaveTextContent('12 dez · Reserva')
      // Both rows' amounts, and nothing else, in the primary's text tone.
      const tinted = column.querySelectorAll('.text-primary-text.numeric')
      expect([...tinted].map((amount) => amount.textContent)).toEqual([
        expect.stringMatching(/^R\$\s?200,00$/),
        expect.stringMatching(/^R\$\s?500,00$/),
      ])
    })

    it('opens a savings row in the Guardou form, and deletes it through its confirmation', async () => {
      useLedgerStore.setState({
        savingsEntries: { [DECEMBER]: [saved('s1', 'Emergency', 30000, 'reserve')] },
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      await user.click(screen.getByRole('button', { name: 'Edit Emergency' }))
      const form = await screen.findByTestId('entry-form')
      expect(within(form).getByTestId('entry-name')).toHaveValue('Emergency')
      expect(within(form).queryByRole('radiogroup', { name: 'Repeats' })).toBeNull()
      await user.keyboard('{Escape}')

      await user.click(screen.getByRole('button', { name: 'Delete Emergency' }))
      await user.click(await screen.findByTestId('entry-delete-confirm'))
      expect(ledger().savingsEntries[DECEMBER] ?? []).toEqual([])
    })
  })

  it('groups income by category, and Despesas as Fixas, Variáveis and Cartão / Parcelas', () => {
    useCatalogStore.setState({
      creditCards: [
        {
          id: NUBANK,
          name: 'Nubank',
          color: 'oklch(0.62 0.10 250)' as HexColor,
          limit: null,
          order: 0,
        },
      ],
    })
    useLedgerStore.setState({
      incomes: {
        [DECEMBER]: [
          makeIncome({
            id: 'i1' as Uuid,
            month: DECEMBER,
            date: '2026-12-05' as IsoDate,
            name: 'Salary',
            amount: 850000 as Cents,
            categoryId: cat('salary'),
          }),
        ],
      },
      expenses: {
        [DECEMBER]: [
          expense('e1', 'Groceries', 51230, 'groceries', '01'),
          expense('e2', 'Market', 10000, 'groceries', '12'),
          { ...expense('e3', 'Fridge', 64000, 'utilities'), cardId: NUBANK },
        ],
      },
      recurrences: [RENT],
    })
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, { locale: 'pt-BR' })

    // The anchor's order, whatever the rows' dates: Groceries (the 1st) precedes Rent (the 5th).
    const expenses = screen.getByTestId('monthly-view-expense')
    const ids = within(expenses)
      .getAllByTestId(/^month-group-/)
      .map((group) => group.dataset.testid)
    expect(ids).toEqual(['month-group-fixed', 'month-group-variable', 'month-group-card'])

    const fixed = screen.getByTestId('month-group-fixed')
    expect(within(fixed).getAllByRole('button')[0]).toHaveTextContent('Fixas')
    expect(fixed).toHaveTextContent('Moradia')

    const variableHead = within(screen.getByTestId('month-group-variable')).getAllByRole(
      'button',
    )[0]
    expect(variableHead).toHaveTextContent('Variáveis')
    expect(variableHead).toHaveTextContent('(2)')
    expect(variableHead).toHaveTextContent(/R\$\s?612,30/)

    // A row on a card names the card on its second line, as the anchor draws it.
    const card = screen.getByTestId('month-group-card')
    expect(within(card).getAllByRole('button')[0]).toHaveTextContent('Cartão / Parcelas')
    expect(card).toHaveTextContent('Fridge')
    expect(card).toHaveTextContent('Nubank')

    const income = screen.getByTestId('monthly-view-income')
    expect(within(income).getByTestId('month-group-salary')).toHaveTextContent('Salary')
    expect(within(income).queryByTestId('month-group-fixed')).toBeNull()

    // The anchor draws an income unsigned, in the income colour.
    const salaryAmounts = within(income).getAllByText(/8\.500/)
    const rowAmount = salaryAmounts.at(-1)
    expect(rowAmount).toHaveClass('text-success-text')
    expect(rowAmount).not.toHaveTextContent('+')
  })

  it('gives every row info, edit and delete, a rule’s row included', () => {
    useLedgerStore.setState({ recurrences: [RENT] })
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const group = screen.getByTestId('month-group-fixed')
    expect(within(group).getByText('Rent')).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: 'Details of Rent' })).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: 'Edit Rent' })).toBeInTheDocument()
    expect(within(group).getByRole('button', { name: 'Delete Rent' })).toBeInTheDocument()
  })

  it('collapses a group from its head, and expands it again', async () => {
    useLedgerStore.setState({
      expenses: { [DECEMBER]: [expense('e1', 'Groceries', 100, 'groceries')] },
    })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const head = within(screen.getByTestId('month-group-variable')).getAllByRole('button')[0]!
    const body = document.getElementById(head.getAttribute('aria-controls')!)!
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(body).not.toHaveAttribute('inert')
    expect(body).toHaveClass('grid-rows-(--rows-expanded)')

    await user.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'false')
    // Collapsed, the rows leave the tab order and the body folds shut.
    expect(body).toHaveAttribute('inert')
    expect(body).toHaveClass('grid-rows-(--rows-collapsed)')

    await user.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(body).not.toHaveAttribute('inert')
  })

  it('starts Cartão / Parcelas folded and the other groups open, as the anchor draws them', async () => {
    useLedgerStore.setState({
      expenses: {
        [DECEMBER]: [
          expense('e1', 'Groceries', 100, 'groceries'),
          { ...expense('e2', 'Fridge', 64000, 'utilities'), cardId: NUBANK },
        ],
      },
    })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const head = (kind: string) =>
      within(screen.getByTestId(`month-group-${kind}`)).getAllByRole('button')[0]!
    expect(head('variable')).toHaveAttribute('aria-expanded', 'true')
    expect(head('card')).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(head('card').getAttribute('aria-controls')!)).toHaveAttribute(
      'inert',
    )

    await user.click(head('card'))
    expect(head('card')).toHaveAttribute('aria-expanded', 'true')
  })

  it('lists an installment plan’s month in Cartão / Parcelas with its 3/12 badge', async () => {
    const plan = makeInstallment({
      id: 'laptop' as Uuid,
      name: 'Laptop',
      cardId: NUBANK,
      startMonth: m('2026-10'),
      amountPerInstallment: 20000 as Cents,
    })
    usePlanningStore.setState({ installments: [plan] })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const group = screen.getByTestId('month-group-card')
    expect(within(group).getByText('Laptop')).toBeInTheDocument()
    expect(within(group).getByText('3/12')).toBeInTheDocument()

    await user.click(within(group).getAllByRole('button')[0]!)
    await user.click(screen.getByRole('button', { name: 'Delete Laptop' }))
    await user.click(await screen.findByTestId('entry-delete-confirm'))
    expect(usePlanningStore.getState().installments).toEqual([])
  })

  it('keeps every row of a dense group, which scrolls inside itself', () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      expense(`e${index}`, `Item ${index}`, 100, 'groceries'),
    )
    useLedgerStore.setState({ expenses: { [DECEMBER]: many } })
    render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    const group = screen.getByTestId('month-group-variable')
    expect(within(group).getByText('(30)')).toBeInTheDocument()
    const last = within(group).getByText('Item 29')
    expect(last).toBeInTheDocument()
    // The rows sit in a capped, scrolling box rather than stretching the page.
    expect(last.closest('.overflow-y-auto')).toHaveClass('max-h-56')
  })

  it('offers See all only when the cap cuts rows off, and lifts it in place', async () => {
    // jsdom lays nothing out: only Variáveis' capped box reports content taller than itself.
    const scroll = vi
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockImplementation(function (this: HTMLElement) {
        const capped = this.classList.contains('max-h-56')
        return capped && this.closest('[data-testid="month-group-variable"]') ? 500 : 0
      })
    const client = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(224)
    useLedgerStore.setState({
      expenses: { [DECEMBER]: [expense('e1', 'Groceries', 100, 'groceries')] },
      recurrences: [RENT],
    })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
      locale: 'pt-BR',
    })

    const variable = screen.getByTestId('month-group-variable')
    const seeAll = within(variable).getByRole('button', { name: 'Ver todos os 1 →' })
    expect(within(screen.getByTestId('month-group-fixed')).queryByText(/Ver todos/)).toBeNull()

    await user.click(seeAll)
    expect(within(variable).queryByText(/Ver todos/)).toBeNull()
    expect(within(variable).getByText('Groceries').closest('.overflow-y-auto')).toBeNull()
    scroll.mockRestore()
    client.mockRestore()
  })

  describe('the month selector', () => {
    it('names the month without its year and offers that year’s months', async () => {
      const onMonthChange = vi.fn()
      const { user } = render(
        <MonthlyViewScreen month={DECEMBER} onMonthChange={onMonthChange} />,
        {
          locale: 'pt-BR',
        },
      )

      const trigger = screen.getByRole('combobox', { name: 'Mês' })
      expect(trigger).toHaveTextContent('Dezembro')
      expect(trigger).not.toHaveTextContent('2026')

      await user.click(trigger)
      const options = await screen.findAllByRole('option')
      expect(options).toHaveLength(12)
      await user.click(screen.getByRole('option', { name: 'Outubro' }))
      expect(onMonthChange).toHaveBeenCalledWith('2026-10')
    })

    it('steps one month with the arrows, and stops at the year’s end', async () => {
      const onMonthChange = vi.fn()
      const { user } = render(
        <MonthlyViewScreen month={DECEMBER} onMonthChange={onMonthChange} />,
        {
          locale: 'pt-BR',
        },
      )

      await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
      expect(onMonthChange).toHaveBeenCalledWith('2026-11')
      expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
    })

    it('stops at January going back', () => {
      render(<MonthlyViewScreen month={m('2026-01')} onMonthChange={noop} />, { locale: 'pt-BR' })

      expect(screen.getByRole('button', { name: 'Mês anterior' })).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled()
    })

    it('ends the year at the horizon when it falls inside it', async () => {
      useLedgerStore.setState({ horizon: m('2027-03') })
      const onMonthChange = vi.fn()
      const { user } = render(
        <MonthlyViewScreen month={m('2027-03')} onMonthChange={onMonthChange} />,
        { locale: 'pt-BR' },
      )

      expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
      await user.click(screen.getByRole('combobox', { name: 'Mês' }))
      const options = await screen.findAllByRole('option')
      expect(options.map((option) => option.textContent)).toEqual(['Janeiro', 'Fevereiro', 'Março'])
    })

    it('steps back inside the horizon from a month that fell past it', async () => {
      useLedgerStore.setState({ horizon: m('2027-03') })
      const onMonthChange = vi.fn()
      const { user } = render(
        <MonthlyViewScreen month={m('2027-06')} onMonthChange={onMonthChange} />,
        { locale: 'pt-BR' },
      )

      expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
      await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
      expect(onMonthChange).toHaveBeenCalledWith('2027-03')
    })
  })

  it('opens the entry form from Novo lançamento', async () => {
    useLedgerStore.setState({ recurrences: [RENT] })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    await user.click(screen.getByTestId('entry-new'))
    expect(await screen.findByTestId('entry-form')).toBeInTheDocument()
  })

  it('deletes a row through its confirmation', async () => {
    useLedgerStore.setState({
      expenses: { [DECEMBER]: [expense('e1', 'Groceries', 100, 'groceries')] },
    })
    const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

    await user.click(screen.getByRole('button', { name: 'Delete Groceries' }))
    await user.click(await screen.findByTestId('entry-delete-confirm'))
    expect(ledger().expenses[DECEMBER] ?? []).toEqual([])
  })

  describe('the info panel', () => {
    it('shows a rule’s amount, schedule and the months that differ', async () => {
      useLedgerStore.setState({ recurrences: [RENT] })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByRole('button', { name: 'Detalhes de Rent' }))
      const panel = await screen.findByTestId('entry-info')
      expect(within(panel).getByRole('heading', { name: 'Rent' })).toBeInTheDocument()
      expect(panel).toHaveTextContent(/Valor\s*R\$\s?2\.400,00/)
      expect(panel).toHaveTextContent('Todo dia 5')
      expect(panel).toHaveTextContent('jul 2026')
      expect(panel).toHaveTextContent('Não termina')

      const october = within(panel).getByTestId('entry-info-month-2026-10')
      expect(october).toHaveTextContent(/out 2026 · R\$\s?2\.550,00/)
      expect(october).toHaveTextContent(/A regra diz R\$\s?2\.400,00/)
      expect(within(panel).getByTestId('entry-info-month-2026-11')).toHaveTextContent(
        'nov 2026 · Pulado',
      )
    })

    it('words an override that keeps the amount by what it changes', async () => {
      useLedgerStore.setState({
        recurrences: [
          {
            ...RENT,
            exceptions: {
              [m('2026-09')]: { override: { day: 12, name: 'Rent + fee' } },
              [m('2026-10')]: {
                override: { amount: 255000 as Cents, categoryId: cat('groceries') },
              },
            },
          },
        ],
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByRole('button', { name: 'Detalhes de Rent' }))
      const panel = await screen.findByTestId('entry-info')
      const september = within(panel).getByTestId('entry-info-month-2026-09')
      expect(september).toHaveTextContent(/set 2026 · R\$\s?2\.400,00/)
      expect(september).toHaveTextContent('Difere da regra: nome e dia')
      expect(september).not.toHaveTextContent('A regra diz')
      const october = within(panel).getByTestId('entry-info-month-2026-10')
      expect(october).toHaveTextContent(/A regra diz R\$\s?2\.400,00/)
      expect(october).toHaveTextContent('Difere da regra: categoria')
    })

    it('restores a differing month, which leaves the list', async () => {
      useLedgerStore.setState({ recurrences: [RENT] })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByRole('button', { name: 'Detalhes de Rent' }))
      const panel = await screen.findByTestId('entry-info')
      await user.click(within(panel).getByRole('button', { name: 'Restaurar out 2026' }))

      expect(ledger().recurrences[0]?.exceptions[m('2026-10')]).toBeUndefined()
      expect(within(panel).queryByTestId('entry-info-month-2026-10')).toBeNull()
      expect(within(panel).getByTestId('entry-info-month-2026-11')).toBeInTheDocument()

      await user.click(within(panel).getByRole('button', { name: 'Restaurar nov 2026' }))
      expect(within(panel).queryByTestId('entry-info-differing')).toBeNull()
    })

    it('shows a single entry’s amount, date, category, card and note, and draws no footer', async () => {
      useCatalogStore.setState({ creditCards: [NUBANK_CARD] })
      useLedgerStore.setState({
        expenses: {
          [DECEMBER]: [
            {
              ...expense('e1', 'Fridge', 64000, 'groceries', '08'),
              cardId: NUBANK,
              description: 'Black Friday deal',
            },
          ],
        },
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByRole('button', { name: 'Detalhes de Fridge' }))
      const panel = await screen.findByTestId('entry-info')
      expect(panel).toHaveTextContent(/Valor\s*R\$\s?640,00/)
      expect(panel).toHaveTextContent(/Data\s*08 de dez\.? de 2026/)
      expect(panel).toHaveTextContent('CategoriaMercado')
      expect(panel).toHaveTextContent('CartãoNubank')
      expect(panel).toHaveTextContent('NotaBlack Friday deal')
      expect(panel).not.toHaveTextContent('Repete')
      expect(panel.querySelector('footer')).toBeNull()
    })

    it('leaves Card and Note out of an entry that has neither', async () => {
      useLedgerStore.setState({
        expenses: { [DECEMBER]: [expense('e1', 'Groceries', 51230, 'groceries')] },
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />)

      await user.click(screen.getByRole('button', { name: 'Details of Groceries' }))
      const panel = await screen.findByTestId('entry-info')
      expect(panel).toHaveTextContent(/Amount\s*R\$\s?512\.30/)
      expect(panel).toHaveTextContent('Category')
      expect(panel).not.toHaveTextContent('Card')
      expect(panel).not.toHaveTextContent('Note')
    })

    it('shows a savings entry’s place and yield, and leaves them out when not given', async () => {
      useLedgerStore.setState({
        savingsEntries: {
          [DECEMBER]: [
            saved('s1', 'Viagem', 50000, 'objectives', {
              location: 'Conta Nubank',
              yieldRate: '100% CDI',
            }),
            saved('s2', 'Reserva extra', 20000, 'reserve'),
          ],
        },
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByRole('button', { name: 'Detalhes de Viagem' }))
      const panel = await screen.findByTestId('entry-info')
      expect(panel).toHaveTextContent(/Valor\s*R\$\s?500,00/)
      expect(panel).toHaveTextContent('CategoriaObjetivos')
      expect(panel).toHaveTextContent('LocalConta Nubank')
      expect(panel).toHaveTextContent('Rendimento100% CDI')
      expect(panel).not.toHaveTextContent('Cartão')
      await user.keyboard('{Escape}')

      await user.click(screen.getByRole('button', { name: 'Detalhes de Reserva extra' }))
      await vi.waitFor(() =>
        expect(screen.getByTestId('entry-info')).not.toHaveTextContent('Local'),
      )
      expect(screen.getByTestId('entry-info')).not.toHaveTextContent('Rendimento')
    })

    it('shows an installment plan’s month as one instalment, numbered, on its card', async () => {
      useCatalogStore.setState({ creditCards: [NUBANK_CARD] })
      usePlanningStore.setState({
        installments: [
          makeInstallment({
            id: 'laptop' as Uuid,
            name: 'Laptop',
            cardId: NUBANK,
            startMonth: m('2026-10'),
            amountPerInstallment: 20000 as Cents,
          }),
        ],
      })
      const { user } = render(<MonthlyViewScreen month={DECEMBER} onMonthChange={noop} />, {
        locale: 'pt-BR',
      })

      await user.click(screen.getByTestId('month-group-card').querySelector('button')!)
      await user.click(screen.getByRole('button', { name: 'Detalhes de Laptop' }))
      const panel = await screen.findByTestId('entry-info')
      expect(panel).toHaveTextContent(/Valor\s*R\$\s?200,00/)
      expect(panel).toHaveTextContent('Parcela3 de 12')
      expect(panel).toHaveTextContent('CartãoNubank')
      expect(panel).not.toHaveTextContent('Data')
    })
  })
})
