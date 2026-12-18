import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IsoDate } from '@/domain/date'
import { render, screen, waitFor } from '@/test/render'
import { DatePicker } from './DatePicker'

function Harness({ initial = null }: { initial?: IsoDate | null }) {
  const [value, setValue] = useState<IsoDate | null>(initial)

  return (
    <>
      <DatePicker label="Date" value={value} onChange={setValue} />
      <output>{value ?? 'none'}</output>
    </>
  )
}

const day = (name: string) => screen.getByRole('button', { name })

describe('DatePicker', () => {
  beforeEach(() => {
    // Only Date: today is 19 July 2026. Timers stay real so focus moves land.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 6, 19, 10, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('labels its trigger and shows the placeholder while there is no date', () => {
    render(<Harness />)

    expect(screen.getByRole('button', { name: 'Date' })).toHaveTextContent('Pick a date')
  })

  it('marks itself invalid and announces an error', () => {
    render(<DatePicker label="Date" value={null} onChange={() => {}} error="Pick a date." />)

    const trigger = screen.getByRole('button', { name: 'Date' })
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveAccessibleDescription('Pick a date.')
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a date.')
  })

  it('shows the chosen date in the reader locale', () => {
    render(<Harness initial={'2026-07-16' as IsoDate} />, { locale: 'pt-BR' })

    expect(screen.getByRole('button', { name: 'Date' })).toHaveTextContent('16 de jul. de 2026')
  })

  it('draws a single-digit day with two digits, as the design does', () => {
    render(<Harness initial={'2026-07-05' as IsoDate} />, { locale: 'pt-BR' })

    expect(screen.getByRole('button', { name: 'Date' })).toHaveTextContent('05 de jul. de 2026')
  })

  it('opens on the chosen month, with the month and weekdays from Intl', async () => {
    const { user } = render(<Harness initial={'2026-07-16' as IsoDate} />)

    await user.click(screen.getByRole('button', { name: 'Date' }))

    const grid = screen.getByRole('grid', { name: 'July 2026' })
    expect(grid).toBeInTheDocument()
    expect(screen.getAllByRole('columnheader')[0]).toHaveAttribute('abbr', 'Sunday')
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
    ])
  })

  it('marks the cell of the selected day as selected and today as the current date', async () => {
    const { user } = render(<Harness initial={'2026-07-16' as IsoDate} />)
    await user.click(screen.getByRole('button', { name: 'Date' }))

    expect(screen.getByRole('gridcell', { selected: true })).toContainElement(
      day('Thursday, July 16, 2026'),
    )
    expect(screen.getAllByRole('gridcell', { selected: true })).toHaveLength(1)
    expect(day('Sunday, July 19, 2026')).toHaveAttribute('aria-current', 'date')
  })

  it('opens on today when there is no date yet, and focuses it', async () => {
    const { user } = render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Date' }))

    expect(screen.getByRole('grid', { name: 'July 2026' })).toBeInTheDocument()
    await waitFor(() => expect(day('Sunday, July 19, 2026')).toHaveFocus())
  })

  it('picks a day on click, closes, and returns focus to the trigger', async () => {
    const { user } = render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Date' }))

    await user.click(day('Wednesday, July 22, 2026'))

    expect(screen.getByRole('status')).toHaveTextContent('2026-07-22')
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Date' })).toHaveFocus())
  })

  it('pages months with the header buttons, labelled from the messages', async () => {
    const { user } = render(<Harness initial={'2026-01-31' as IsoDate} />, { locale: 'pt-BR' })
    await user.click(screen.getByRole('button', { name: 'Date' }))

    await user.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect(screen.getByRole('grid', { name: 'dezembro de 2025' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    await user.click(screen.getByRole('button', { name: 'Próximo mês' }))
    expect(screen.getByRole('grid', { name: 'fevereiro de 2026' })).toBeInTheDocument()
  })

  it('keeps only one day in the tab order', async () => {
    const { user } = render(<Harness initial={'2026-07-16' as IsoDate} />)
    await user.click(screen.getByRole('button', { name: 'Date' }))

    const tabbable = screen
      .getAllByRole('button')
      .filter((button) => button.dataset.date && button.tabIndex === 0)
    expect(tabbable.map((button) => button.dataset.date)).toEqual(['2026-07-16'])
  })

  it('walks the grid from the keyboard and picks with Enter', async () => {
    const { user } = render(<Harness initial={'2026-07-16' as IsoDate} />)
    await user.click(screen.getByRole('button', { name: 'Date' }))
    await waitFor(() => expect(day('Thursday, July 16, 2026')).toHaveFocus())

    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(day('Friday, July 17, 2026')).toHaveFocus())
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(day('Friday, July 24, 2026')).toHaveFocus())
    await user.keyboard('{Home}')
    await waitFor(() => expect(day('Sunday, July 19, 2026')).toHaveFocus())
    await user.keyboard('{End}')
    await waitFor(() => expect(day('Saturday, July 25, 2026')).toHaveFocus())

    await user.keyboard('{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('2026-07-25')
  })

  it('crosses into the next month from the keyboard, and pages a month keeping the day', async () => {
    const { user } = render(<Harness initial={'2026-07-31' as IsoDate} />)
    await user.click(screen.getByRole('button', { name: 'Date' }))
    await waitFor(() => expect(day('Friday, July 31, 2026')).toHaveFocus())

    await user.keyboard('{ArrowRight}')
    await waitFor(() => expect(day('Saturday, August 1, 2026')).toHaveFocus())
    expect(screen.getByRole('grid', { name: 'August 2026' })).toBeInTheDocument()

    // PageUp keeps the day of the month: 1 August → 1 July.
    await user.keyboard('{PageUp}')
    await waitFor(() => expect(day('Wednesday, July 1, 2026')).toHaveFocus())
  })

  it('closes on Escape without changing the value', async () => {
    const { user } = render(<Harness initial={'2026-07-16' as IsoDate} />)
    await user.click(screen.getByRole('button', { name: 'Date' }))

    await user.keyboard('{ArrowRight}{Escape}')

    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('2026-07-16')
  })
})
