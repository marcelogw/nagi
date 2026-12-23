import { act } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { IsoDate } from '@/domain/date'
import type { CardId, HexColor } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { makeExpense, makeInstallment } from '@/domain/testing/fixtures'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { render, screen, within } from '@/test/render'
import { MonthlyViewScreen } from './MonthlyViewScreen'

const DECEMBER = '2026-12' as Month
const card = (id: string, name: string, order: number) => ({
  id: id as CardId,
  name,
  color: 'oklch(0.62 0.10 250)' as HexColor,
  limit: null,
  order,
})
const NUBANK = card('nubank', 'Nubank', 0)
const ITAU = card('itau', 'Itaú', 1)

const bills = () => useLedgerStore.getState().cardBills[DECEMBER]
const typeBill = (total: number) =>
  useLedgerStore
    .getState()
    .setCardBill({ cardId: NUBANK.id, month: DECEMBER, total: total as Cents })
const show = () => render(<MonthlyViewScreen month={DECEMBER} onMonthChange={() => {}} />)
const amountField = () => screen.getByTestId<HTMLInputElement>('card-bill-total')

describe("a card's bill on the monthly view", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 16, 12, 0))
    useSettingsStore.setState({ currency: 'BRL' })
    useToastStore.setState({ toasts: [] })
    useCatalogStore.setState({
      categories: [...DEFAULT_CATEGORIES],
      creditCards: [NUBANK, ITAU],
    })
    useLedgerStore.setState({
      incomes: {},
      expenses: {
        [DECEMBER]: [
          makeExpense({
            id: 'course' as Uuid,
            month: DECEMBER,
            date: '2026-12-10' as IsoDate,
            name: 'Course',
            amount: 600000 as Cents,
            cardId: NUBANK.id,
          }),
        ],
      },
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: '2027-12' as Month,
    })
    usePlanningStore.setState({
      installments: [
        makeInstallment({
          id: 'plan' as Uuid,
          cardId: NUBANK.id,
          startMonth: DECEMBER,
          totalInstallments: 12,
          amountPerInstallment: 120000 as Cents,
        }),
      ],
      goals: [],
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens on what the card already holds, and saving a total counts the bill once', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByTestId('card-bill-new'))
    expect(amountField()).toHaveValue('7,200.00')

    await user.clear(amountField())
    await user.type(amountField(), '10000')
    await user.click(screen.getByTestId('card-bill-save'))

    expect(bills()).toEqual([{ cardId: 'nubank', month: DECEMBER, total: 1000000 }])
    const group = screen.getByTestId('month-group-card')
    expect(group).toHaveTextContent('10,000.00')
    expect(group).toHaveTextContent('Bill — other')
    expect(group).toHaveTextContent('2,800.00')
  })

  it('warns while typing a total below what is known, and saves it all the same', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByTestId('card-bill-new'))
    await user.clear(amountField())
    await user.type(amountField(), '100')
    expect(screen.getByTestId('card-bill-known')).toHaveTextContent('This total looks too low')
    await user.click(screen.getByTestId('card-bill-save'))

    const group = screen.getByTestId('month-group-card')
    expect(group).toHaveTextContent('Nubank · the total looks too low')
    expect(group).toHaveTextContent('7,200.00')
  })

  it('asks for a total when the field is empty, and takes zero for no bill', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByTestId('card-bill-new'))
    await user.clear(amountField())
    await user.click(screen.getByTestId('card-bill-save'))
    expect(screen.getByText('Enter the bill total.')).toBeInTheDocument()
    expect(bills()).toBeUndefined()

    await user.type(amountField(), '0')
    await user.click(screen.getByTestId('card-bill-save'))
    expect(bills()?.[0]?.total).toBe(0)
  })

  it('offers only the cards with no total yet, and no button once every card has one', () => {
    act(() => {
      typeBill(1000000)
    })
    show()
    expect(screen.getByTestId('card-bill-new')).toBeInTheDocument()
    act(() => {
      useLedgerStore.getState().setCardBill({ cardId: ITAU.id, month: DECEMBER, total: 0 as Cents })
    })
    expect(screen.queryByTestId('card-bill-new')).toBeNull()
  })

  it('removes a total from its row, and Undo puts it back', async () => {
    const user = userEvent.setup()
    act(() => {
      typeBill(1000000)
    })
    show()
    const group = screen.getByTestId('month-group-card')
    await user.click(within(group).getAllByRole('button')[0]!)
    await user.click(
      within(group)
        .getAllByRole('button', { name: /delete/i })
        .at(-1)!,
    )
    expect(bills()).toBeUndefined()
    expect(group).toHaveTextContent('7,200.00')

    act(() => useToastStore.getState().toasts[0]?.action?.run())
    expect(bills()?.[0]?.total).toBe(1000000)
  })

  it('keeps a total typed after the removal when Undo comes late', () => {
    act(() => {
      typeBill(1000000)
    })
    show()
    act(() =>
      screen.getByRole('button', { name: 'Delete Bill — other, Nubank', hidden: true }).click(),
    )
    act(() => {
      typeBill(950000)
    })
    act(() => useToastStore.getState().toasts[0]?.action?.run())
    expect(bills()?.[0]?.total).toBe(950000)
  })

  it('changes a total from its row, starting from the one typed', async () => {
    const user = userEvent.setup()
    act(() => {
      typeBill(1000000)
    })
    show()
    const group = screen.getByTestId('month-group-card')
    await user.click(within(group).getAllByRole('button')[0]!)
    await user.click(within(group).getAllByRole('button', { name: /edit/i }).at(-1)!)
    expect(amountField()).toHaveValue('10,000.00')
  })

  it('splits the bill in its info panel', async () => {
    const user = userEvent.setup()
    act(() => {
      typeBill(1000000)
    })
    show()
    const group = screen.getByTestId('month-group-card')
    await user.click(within(group).getAllByRole('button')[0]!)
    await user.click(
      within(group)
        .getAllByRole('button', { name: /info|details/i })
        .at(-1)!,
    )
    const info = screen.getByTestId('card-bill-info')
    for (const amount of ['10,000.00', '7,200.00', '2,800.00']) {
      expect(info).toHaveTextContent(amount)
    }
  })

  it('merges the bills when a card is deleted, and the month keeps its total', () => {
    act(() => {
      typeBill(1000000)
      useCatalogStore.getState().deleteCard(NUBANK.id, ITAU.id)
    })
    show()
    expect(bills()).toEqual([{ cardId: 'itau', month: DECEMBER, total: 1000000 }])
    expect(screen.getByTestId('month-group-card')).toHaveTextContent('10,000.00')
  })

  it('refuses a total for a card that is gone', () => {
    useCatalogStore.setState({ creditCards: [ITAU] })
    useLedgerStore.setState({ expenses: {} })
    expect(() => typeBill(100)).toThrow('Credit card not found')
  })
})
