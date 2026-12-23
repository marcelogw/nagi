import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AnalyticsWindow } from '@/domain/analytics'
import type { Uuid } from '@/domain/ids'
import type { Month } from '@/domain/month'
import {
  makeExpense,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from '@/domain/testing/fixtures'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useWindowColumns } from './use-window-columns'

const m = (value: string) => value as Month
const END = m('2026-07')

const columnsOf = (window: AnalyticsWindow) =>
  renderHook(() => useWindowColumns(window, END)).result.current

describe('useWindowColumns', () => {
  beforeEach(() => {
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: m('2026-12'),
    })
    usePlanningStore.setState({ installments: [], goals: [] })
  })

  it('has no months with nothing recorded', () => {
    expect(columnsOf('year')).toEqual([])
  })

  it('has no months when everything recorded is still to come', () => {
    usePlanningStore.setState({ installments: [makeInstallment({ startMonth: m('2026-08') })] })
    expect(columnsOf('year')).toEqual([])
  })

  it('joins entries, rules, plans and savings, month by month, oldest first', () => {
    useLedgerStore.setState({
      incomes: { [END]: [makeIncome({ month: END })] },
      savingsEntries: { [m('2026-06')]: [makeSavingsEntry({ month: m('2026-06') })] },
      recurrences: [makeRecurrence({ id: 'rent' as Uuid, startMonth: m('2026-01') })],
    })
    usePlanningStore.setState({ installments: [makeInstallment({ startMonth: END })] })

    const columns = columnsOf('two-months')
    expect(
      columns.map(({ month, income, expense, savings }) => [
        month,
        income.length,
        expense.map((row) => row.source),
        savings.length,
      ]),
    ).toEqual([
      ['2026-06', 0, ['rule'], 1],
      ['2026-07', 1, ['rule', 'installment'], 0],
    ])
  })

  it('starts at the first month with a row and keeps the empty ones after it', () => {
    useLedgerStore.setState({
      expenses: { [m('2026-05')]: [makeExpense({ month: m('2026-05') })] },
    })
    const columns = columnsOf('half-year')
    expect(columns.map((column) => column.month)).toEqual(['2026-05', '2026-06', '2026-07'])
    expect(columns.map((column) => column.expense.length)).toEqual([1, 0, 0])
  })

  it('keeps the window’s months when the entries are all older than it', () => {
    useLedgerStore.setState({
      expenses: { [m('2025-01')]: [makeExpense({ month: m('2025-01') })] },
    })
    const columns = columnsOf('quarter')
    expect(columns.map((column) => column.month)).toEqual(['2026-05', '2026-06', '2026-07'])
    expect(columns.every((column) => column.expense.length === 0)).toBe(true)
  })

  it('returns the same array until something it reads changes', () => {
    useLedgerStore.setState({ recurrences: [makeRecurrence()] })
    const { result, rerender } = renderHook(() => useWindowColumns('quarter', END))
    const first = result.current
    rerender()
    expect(result.current).toBe(first)

    act(() => {
      usePlanningStore.setState({ installments: [makeInstallment({ startMonth: END })] })
    })
    expect(result.current).not.toBe(first)
  })
})
