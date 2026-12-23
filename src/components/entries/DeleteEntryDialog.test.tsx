import { useState } from 'react'
import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardId, CategoryId, CreditCard, Recurrence } from '@/domain/entities'
import type { EditTarget } from '@/domain/entry-form'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { expandMonth } from '@/domain/recurrence'
import { makeExpense, makeRecurrence, makeSavingsEntry } from '@/domain/testing/fixtures'
import { Toaster } from '@/components/overlays/Toaster'
import { render, screen, within } from '@/test/render'
import { checkSnapshot } from '@/persistence/import'
import { currentSnapshot } from '@/stores/backup'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { DeleteEntryDialog } from './DeleteEntryDialog'

const m = (value: string) => value as Month
const DECEMBER = m('2026-12')

const RENT: Recurrence = makeRecurrence({
  id: 'rent' as Uuid,
  startMonth: m('2026-07'),
  template: { name: 'Rent', day: 5, amount: 240000 as Cents, categoryId: 'housing' as CategoryId },
})

function ruleTarget(rule: Recurrence, month: Month): EditTarget {
  const [occurrence] = expandMonth([rule], month, m('2027-12'))
  if (occurrence === undefined) throw new Error('no occurrence')
  return { kind: 'expense', row: { source: 'rule', date: occurrence.date, occurrence } }
}

/** The dialog as a screen holds it: open until it reports itself closed. */
function Harness({
  target,
  month,
  onOpenChange,
}: {
  target: EditTarget
  month: Month
  onOpenChange: (open: boolean) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <DeleteEntryDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          onOpenChange(next)
        }}
        month={month}
        target={target}
      />
      <Toaster />
    </>
  )
}

function renderDelete(target: EditTarget, month: Month = DECEMBER) {
  const onOpenChange = vi.fn()
  const result = render(<Harness target={target} month={month} onOpenChange={onOpenChange} />)
  return { ...result, onOpenChange }
}

const ledger = () => useLedgerStore.getState()

describe('DeleteEntryDialog', () => {
  beforeEach(() => {
    useSettingsStore.setState({ currency: 'BRL' })
    useToastStore.setState({ toasts: [] })
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: m('2027-12'),
    })
  })

  it('confirms a single entry by name and amount, then deletes it', async () => {
    const entry = makeExpense({
      id: 'e1' as Uuid,
      name: 'Monthly groceries',
      amount: 51230 as Cents,
    })
    useLedgerStore.setState({ expenses: { [entry.month]: [entry] } })
    const { user, onOpenChange } = renderDelete(
      { kind: 'expense', row: { source: 'entry', date: entry.date, entry } },
      entry.month,
    )

    const dialog = screen.getByRole('alertdialog', { name: 'Delete entry?' })
    expect(dialog).toHaveAccessibleDescription(
      "This removes “Monthly groceries” (R$512.30). It can't be undone afterwards.",
    )
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(ledger().expenses[entry.month] ?? []).toEqual([])
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('deletes a savings entry the same way', async () => {
    const entry = makeSavingsEntry({ id: 's1' as Uuid })
    useLedgerStore.setState({ savingsEntries: { [entry.month]: [entry] } })
    const { user } = renderDelete({ kind: 'savings', entry }, entry.month)

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(ledger().savingsEntries[entry.month] ?? []).toEqual([])
  })

  it.each([
    ['entry', () => useLedgerStore.setState({ expenses: {} })],
    ['rule', () => useLedgerStore.setState({ recurrences: [] })],
  ])('says so when another tab already deleted the %s', async (kind, removeIt) => {
    const entry = makeExpense({ id: 'e1' as Uuid })
    useLedgerStore.setState({ expenses: { [entry.month]: [entry] }, recurrences: [RENT] })
    const target: EditTarget =
      kind === 'rule'
        ? ruleTarget(RENT, DECEMBER)
        : { kind: 'expense', row: { source: 'entry', date: entry.date, entry } }
    const { user, onOpenChange } = renderDelete(target)

    // In braces: a persisted store's `setState` returns a promise, which `act` would wait on.
    act(() => {
      removeIt()
    })
    await user.click(
      screen.getByRole('button', { name: kind === 'rule' ? 'Only December' : 'Delete' }),
    )

    const toast = await screen.findByTestId('toast')
    expect(toast).toHaveTextContent('This item was changed or removed in another tab')
    expect(toast).not.toHaveTextContent('skipped')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('Cancel keeps the entry', async () => {
    const entry = makeExpense({ id: 'e1' as Uuid })
    useLedgerStore.setState({ expenses: { [entry.month]: [entry] } })
    const { user } = renderDelete(
      { kind: 'expense', row: { source: 'entry', date: entry.date, entry } },
      entry.month,
    )

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(ledger().expenses[entry.month]).toEqual([entry])
  })

  describe("a rule's month", () => {
    beforeEach(() => {
      useLedgerStore.setState({ recurrences: [RENT] })
    })

    it('asks the scope, naming when the rule started', () => {
      renderDelete(ruleTarget(RENT, DECEMBER))

      const dialog = screen.getByRole('alertdialog', { name: 'Delete “Rent”?' })
      expect(dialog).toHaveAccessibleDescription(
        'It repeats every month since Jul 2026. The months before December stay as they are.',
      )
      expect(within(dialog).getByRole('button', { name: 'December onwards' })).toBeInTheDocument()
    })

    it('"Only" skips the month, and the toast’s Undo puts back what was there', async () => {
      const overridden: Recurrence = {
        ...RENT,
        exceptions: { [DECEMBER]: { override: { amount: 255000 as Cents } } },
      }
      useLedgerStore.setState({ recurrences: [overridden] })
      const { user } = renderDelete(ruleTarget(overridden, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Only December' }))

      expect(ledger().recurrences[0]?.exceptions[DECEMBER]).toEqual({ skip: true })
      const toast = await screen.findByTestId('toast')
      expect(toast).toHaveTextContent('Rent skipped in December')
      expect(toast).toHaveTextContent('The other months carry on.')

      await user.click(within(toast).getByRole('button', { name: 'Undo' }))

      expect(ledger().recurrences).toEqual([overridden])
    })

    it('Undo is a no-op once the rule is gone', async () => {
      const { user } = renderDelete(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Only December' }))
      const toast = await screen.findByTestId('toast')
      useLedgerStore.getState().deleteRuleFrom(RENT.id, RENT.startMonth)
      await user.click(within(toast).getByRole('button', { name: 'Undo' }))

      expect(ledger().recurrences).toEqual([])
    })

    it('Undo keeps the skip, and says why, once the card the month named is deleted', async () => {
      const [gone, kept] = ['gone', 'kept'].map((id, order) => ({
        id: id as CardId,
        name: id,
        color: 'brand-ink',
        limit: null,
        order,
      })) as [CreditCard, CreditCard]
      useCatalogStore.setState({ creditCards: [gone, kept] })
      const overridden: Recurrence = {
        ...RENT,
        exceptions: { [DECEMBER]: { override: { cardId: gone.id } } },
      }
      useLedgerStore.setState({ recurrences: [overridden] })
      const { user } = renderDelete(ruleTarget(overridden, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Only December' }))
      const toast = await screen.findByTestId('toast')
      useCatalogStore.getState().deleteCard(gone.id, kept.id)
      await user.click(within(toast).getByRole('button', { name: 'Undo' }))

      expect(ledger().recurrences).toEqual([
        { ...RENT, exceptions: { [DECEMBER]: { skip: true } } },
      ])
      expect(await screen.findByText("Couldn't bring Rent back in December")).toBeInTheDocument()
      expect(checkSnapshot(currentSnapshot())).toMatchObject({ ok: true })
    })

    it('Undo leaves alone a month already brought back', async () => {
      const { user } = renderDelete(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Only December' }))
      const toast = await screen.findByTestId('toast')
      const override = { override: { amount: 1 as Cents } }
      ledger().setRuleException(RENT.id, DECEMBER, override)
      await user.click(within(toast).getByRole('button', { name: 'Undo' }))

      expect(ledger().recurrences[0]?.exceptions).toEqual({ [DECEMBER]: override })
    })

    it('offers no Undo for a month another tab already skipped', async () => {
      const { user } = renderDelete(ruleTarget(RENT, DECEMBER))
      act(() => {
        ledger().setRuleException(RENT.id, DECEMBER, { skip: true })
      })
      await user.click(screen.getByRole('button', { name: 'Only December' }))

      expect(await screen.findByTestId('toast')).toHaveTextContent('changed or removed')
      expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    })

    it('"onwards" ends the rule before the month', async () => {
      const { user } = renderDelete(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'December onwards' }))

      expect(ledger().recurrences).toEqual([{ ...RENT, endMonth: '2026-11' }])
    })

    it('reads "Delete all" at the first month, and deletes the rule', async () => {
      const { user } = renderDelete(ruleTarget(RENT, m('2026-07')), m('2026-07'))

      const dialog = screen.getByRole('alertdialog', { name: 'Delete “Rent”?' })
      expect(dialog).toHaveAccessibleDescription('It repeats every month since Jul 2026.')
      await user.click(within(dialog).getByRole('button', { name: 'Delete all' }))

      expect(ledger().recurrences).toEqual([])
    })

    it('the ✕ deletes nothing', async () => {
      const { user } = renderDelete(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(ledger().recurrences).toEqual([RENT])
    })
  })
})
