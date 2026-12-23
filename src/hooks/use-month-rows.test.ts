import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Uuid } from '@/domain/ids'
import { currentMonth, nextMonth, type Month } from '@/domain/month'
import { makeExpense, makeIncome, makeRecurrence } from '@/domain/testing/fixtures'
import { useLedgerStore } from '@/stores/ledger-store'
import { useMonthRows } from './use-month-rows'

describe('useMonthRows', () => {
  const month = currentMonth()

  beforeEach(() => {
    useLedgerStore.setState({
      incomes: { [month]: [makeIncome({ month })] },
      expenses: { [month]: [makeExpense({ month, date: `${month}-20` as never })] },
      savingsEntries: {},
      cardBills: {},
      recurrences: [
        makeRecurrence({ id: 'rent' as Uuid, startMonth: month }),
        makeRecurrence({ id: 'salary' as Uuid, kind: 'income', startMonth: month }),
      ],
      horizon: '2000-01' as Month,
    })
  })

  it('joins the month’s stored entries of one kind with its rules’ occurrences', () => {
    const { result } = renderHook(() => useMonthRows('expense', month))
    expect(result.current.map((row) => row.source)).toEqual(['rule', 'entry'])
  })

  it('reads against the effective horizon, never earlier than this December', () => {
    // The stored horizon is long past; the effective one still reaches this month.
    const { result } = renderHook(() => useMonthRows('income', month))
    expect(result.current).toHaveLength(2)
  })

  it('returns the same array until something it reads changes', () => {
    const { result, rerender } = renderHook(() => useMonthRows('expense', month))
    const first = result.current
    rerender()
    expect(result.current).toBe(first)

    act(() => {
      useLedgerStore.setState({ expenses: {} })
    })
    expect(result.current).not.toBe(first)
    expect(result.current.map((row) => row.source)).toEqual(['rule'])
  })

  it('is empty for a month with nothing in it', () => {
    useLedgerStore.setState({ recurrences: [] })
    const { result } = renderHook(() => useMonthRows('expense', nextMonth(month)))
    expect(result.current).toEqual([])
  })
})
