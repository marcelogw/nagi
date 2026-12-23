import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { IsoDate } from '@/domain/date'
import type { CardId, CategoryId, CreditCard, Expense, Recurrence } from '@/domain/entities'
import type { EditTarget } from '@/domain/entry-form'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { expandMonth } from '@/domain/recurrence'
import { installmentOccurrence } from '@/domain/installments'
import { makeExpense, makeInstallment, makeRecurrence } from '@/domain/testing/fixtures'
import { act } from '@testing-library/react'
import { render, screen, waitFor, within } from '@/test/render'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { EntryFormDialog } from './EntryFormDialog'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents
const DECEMBER = m('2026-12')
const HOUSING = 'housing' as CategoryId

/** Aluguel: R$ 2.400,00 on the 5th, every month since July 2026. */
const RENT: Recurrence = makeRecurrence({
  id: 'rent' as Uuid,
  startMonth: m('2026-07'),
  template: { name: 'Rent', day: 5, amount: cents(240000), categoryId: HOUSING },
})

function ruleTarget(rule: Recurrence, month: Month): EditTarget {
  const [occurrence] = expandMonth([rule], month, m('2027-12'))
  if (occurrence === undefined) throw new Error('no occurrence')
  return { kind: 'expense', row: { source: 'rule', date: occurrence.date, occurrence } }
}

function entryTarget(entry: Expense): EditTarget {
  return { kind: 'expense', row: { source: 'entry', date: entry.date, entry } }
}

function renderForm(target?: EditTarget, month: Month = DECEMBER) {
  const onOpenChange = vi.fn()
  const result = render(
    <EntryFormDialog open onOpenChange={onOpenChange} month={month} target={target} />,
  )
  return { ...result, onOpenChange }
}

const ledger = () => useLedgerStore.getState()

const NUBANK: CreditCard = {
  id: 'nubank' as CardId,
  name: 'Nubank',
  color: 'brand-ink',
  limit: null,
  order: 0,
}

describe('EntryFormDialog', () => {
  beforeEach(() => {
    // Only Date: today is 16 December 2026. Timers stay real so Radix settles.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0))
    useSettingsStore.setState({ currency: 'BRL' })
    useCatalogStore.setState({ categories: [...DEFAULT_CATEGORIES] })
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

  async function pick(
    user: ReturnType<typeof render>['user'],
    field: string,
    option: string,
  ): Promise<void> {
    await user.click(screen.getByRole('combobox', { name: field }))
    await user.click(screen.getByRole('option', { name: option }))
  }

  async function save(user: ReturnType<typeof render>['user']) {
    await user.click(screen.getByTestId('entry-form-save'))
  }

  describe('create', () => {
    it('saves an expense once, dated today, and closes', async () => {
      const { user, onOpenChange } = renderForm()

      expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument()
      expect(screen.getByRole('radio', { name: 'Expense' })).toBeChecked()

      await user.type(screen.getByTestId('entry-amount'), '512.30')
      await pick(user, 'Category', 'Groceries')
      await user.type(screen.getByTestId('entry-name'), 'Monthly groceries')
      await save(user)

      const [entry] = ledger().expenses[DECEMBER] ?? []
      expect(entry).toMatchObject({
        name: 'Monthly groceries',
        amount: 51230,
        categoryId: 'groceries',
        date: '2026-12-16',
      })
      expect(ledger().recurrences).toEqual([])
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('dates a new entry on the first of a month other than today’s', () => {
      renderForm(undefined, m('2027-02'))

      expect(screen.getByRole('button', { name: 'Date' })).toHaveTextContent('Feb 01, 2027')
    })

    it('saves an income every month as a rule, with the end and hint shown', async () => {
      const { user } = renderForm()

      await user.click(screen.getByText('Income'))
      await user.type(screen.getByTestId('entry-amount'), '9800')
      await pick(user, 'Category', 'Salary')
      await user.type(screen.getByTestId('entry-name'), 'Salary')
      await user.click(screen.getByText('Every month'))

      expect(screen.getByText('On day 16 of every month, from Dec 2026.')).toBeInTheDocument()
      await pick(user, 'Ends', 'Jun 2027')
      expect(screen.getByRole('combobox', { name: 'Ends' })).toHaveTextContent('In Jun 2027')
      expect(
        screen.getByText('On day 16 of every month, from Dec 2026 to Jun 2027. 7 months.'),
      ).toBeInTheDocument()

      await save(user)

      expect(ledger().incomes).toEqual({})
      expect(ledger().recurrences).toEqual([
        expect.objectContaining({
          kind: 'income',
          startMonth: '2026-12',
          endMonth: '2027-06',
          template: { name: 'Salary', day: 16, amount: 980000, categoryId: 'salary' },
          exceptions: {},
        }),
      ])
    })

    it('saves Guardou as a confirmed savings entry, with no Repete', async () => {
      const { user } = renderForm()

      await user.click(screen.getByText('Saved'))
      expect(screen.queryByRole('radiogroup', { name: 'Repeats' })).not.toBeInTheDocument()

      await user.type(screen.getByTestId('entry-amount'), '300')
      await pick(user, 'Category', 'Reserve')
      await user.type(screen.getByTestId('entry-name'), 'Emergency fund')
      await save(user)

      const [entry] = ledger().savingsEntries[DECEMBER] ?? []
      expect(entry).toMatchObject({ name: 'Emergency fund', amount: 30000, confirmed: true })
      expect(entry).not.toHaveProperty('goalId')
    })

    it('offers only the chosen type’s categories, and drops the choice on a switch', async () => {
      const { user } = renderForm()

      await pick(user, 'Category', 'Groceries')
      await user.click(screen.getByText('Income'))

      const trigger = screen.getByRole('combobox', { name: 'Category' })
      expect(trigger).toHaveTextContent('Choose a category')
      await user.click(trigger)
      const listbox = screen.getByRole('listbox')
      expect(within(listbox).getByRole('option', { name: 'Salary' })).toBeInTheDocument()
      expect(within(listbox).queryByRole('option', { name: 'Groceries' })).not.toBeInTheDocument()
    })

    it('names every missing field and writes nothing', async () => {
      const { user, onOpenChange } = renderForm()

      await save(user)

      const alerts = screen.getAllByRole('alert').map((alert) => alert.textContent)
      expect(alerts).toEqual(['Enter an amount.', 'Choose a category.', 'Give it a name.'])
      expect(ledger().expenses).toEqual({})
      expect(onOpenChange).not.toHaveBeenCalled()
      await waitFor(() => expect(screen.getByTestId('entry-amount')).toHaveFocus())
    })

    it('tells an unreadable amount apart, in the reader’s shape', async () => {
      const { user } = renderForm()

      await user.type(screen.getByTestId('entry-amount'), '12abc')
      await save(user)

      expect(screen.getByText('Enter an amount, like 1,500.00.')).toBeInTheDocument()
    })
  })

  describe('edit a single entry', () => {
    const groceries = makeExpense({
      id: 'groceries-dec' as Uuid,
      month: DECEMBER,
      date: '2026-12-12' as IsoDate,
      name: 'Netflix',
      amount: cents(5590),
      categoryId: 'subscriptions' as CategoryId,
    })

    beforeEach(() => {
      useLedgerStore.setState({ expenses: { [DECEMBER]: [groceries] } })
    })

    it('opens with its values and no type control, and saves a change', async () => {
      const { user } = renderForm(entryTarget(groceries))

      expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument()
      expect(screen.queryByRole('radiogroup', { name: 'Type' })).not.toBeInTheDocument()
      expect(screen.getByTestId('entry-name')).toHaveValue('Netflix')

      await user.clear(screen.getByTestId('entry-name'))
      await user.type(screen.getByTestId('entry-name'), 'Netflix 4K')
      await save(user)

      expect(ledger().expenses[DECEMBER]?.[0]).toMatchObject({
        id: 'groceries-dec',
        name: 'Netflix 4K',
      })
    })

    it('announces the conversion to every month and makes the entry a rule’s first month', async () => {
      const { user } = renderForm(entryTarget(groceries))

      await user.click(screen.getByText('Every month'))

      expect(screen.getByTestId('entry-conversion')).toHaveTextContent(
        "When saved, it repeats on day 12 of every month, from Dec 2026. This entry becomes the rule's first month.",
      )
      await save(user)

      // No scope question: the rule is new.
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(ledger().expenses[DECEMBER] ?? []).toEqual([])
      expect(ledger().recurrences).toEqual([
        expect.objectContaining({
          startMonth: '2026-12',
          endMonth: null,
          template: expect.objectContaining({ name: 'Netflix', day: 12, amount: 5590 }),
        }),
      ])
    })
  })

  describe("edit a rule's month", () => {
    beforeEach(() => {
      useLedgerStore.setState({ recurrences: [RENT] })
    })

    async function raiseRent(user: ReturnType<typeof render>['user']) {
      const amount = screen.getByTestId('entry-amount')
      await user.clear(amount)
      await user.type(amount, '2550')
      await save(user)
    }

    it('asks the scope past the first month, and "Only" writes an override', async () => {
      const { user, onOpenChange } = renderForm(ruleTarget(RENT, DECEMBER))

      expect(screen.getByRole('combobox', { name: 'Ends' })).toHaveTextContent("Doesn't end")
      await raiseRent(user)

      const scope = screen.getByRole('alertdialog', { name: 'Save the change to “Rent”?' })
      expect(scope).toHaveAccessibleDescription(
        'From R$2,400.00 to R$2,550.00. The months before December stay as they are.',
      )
      await user.click(within(scope).getByRole('button', { name: 'Only December' }))

      expect(ledger().recurrences).toEqual([
        { ...RENT, exceptions: { [DECEMBER]: { override: { amount: 255000 } } } },
      ])
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('words the question in pt-BR as the canvas draws it', async () => {
      const onOpenChange = vi.fn()
      const { user } = render(
        <EntryFormDialog
          open
          onOpenChange={onOpenChange}
          month={DECEMBER}
          target={ruleTarget(RENT, DECEMBER)}
        />,
        { locale: 'pt-BR' },
      )

      expect(screen.getByText('Todo dia 5, a partir de jul 2026.')).toBeInTheDocument()
      const amount = screen.getByTestId('entry-amount')
      await user.clear(amount)
      await user.type(amount, '2550')
      await user.click(screen.getByTestId('entry-form-save'))

      const scope = screen.getByRole('alertdialog', { name: 'Salvar a mudança em “Rent”?' })
      expect(scope).toHaveAccessibleDescription(
        'De R$\u00a02.400,00 para R$\u00a02.550,00. Os meses antes de dezembro ficam como estão.',
      )
      expect(within(scope).getByRole('button', { name: 'Só dezembro' })).toBeInTheDocument()
      expect(within(scope).getByRole('button', { name: 'Dezembro em diante' })).toBeInTheDocument()
    })

    it('"onwards" splits the rule at the month', async () => {
      const { user } = renderForm(ruleTarget(RENT, DECEMBER))

      await raiseRent(user)
      await user.click(screen.getByRole('button', { name: 'December onwards' }))

      const [before, after] = ledger().recurrences
      expect(before).toMatchObject({ id: 'rent', endMonth: '2026-11' })
      expect(after).toMatchObject({ startMonth: '2026-12', template: { amount: 255000 } })
    })

    it('the ✕ cancels the question and leaves the form open', async () => {
      const { user, onOpenChange } = renderForm(ruleTarget(RENT, DECEMBER))

      await raiseRent(user)
      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: 'Edit entry' })).toBeInTheDocument()
      expect(ledger().recurrences).toEqual([RENT])
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('edits the whole rule at its first month, without asking', async () => {
      const { user } = renderForm(ruleTarget(RENT, m('2026-07')))

      await raiseRent(user)

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(ledger().recurrences).toEqual([
        { ...RENT, template: { ...RENT.template, amount: 255000 } },
      ])
    })

    it('moves only the end without asking', async () => {
      const { user } = renderForm(ruleTarget(RENT, DECEMBER))

      await pick(user, 'Ends', 'Jun 2027')
      await save(user)

      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
      expect(ledger().recurrences).toEqual([{ ...RENT, endMonth: '2027-06' }])
    })

    it('announces the conversion to once and leaves a single entry in the month', async () => {
      const { user } = renderForm(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByText('Once'))

      expect(screen.getByTestId('entry-conversion')).toHaveTextContent(
        'When saved, “Rent” stays only in December and leaves January onwards. The months before December stay as they are.',
      )
      await save(user)

      expect(ledger().recurrences).toEqual([{ ...RENT, endMonth: '2026-11' }])
      expect(ledger().expenses[DECEMBER]).toEqual([
        expect.objectContaining({ name: 'Rent', amount: 240000, date: '2026-12-05' }),
      ])
    })

    it('keeps a repeating month’s date inside the month', async () => {
      const { user } = renderForm(ruleTarget(RENT, DECEMBER))

      await user.click(screen.getByRole('button', { name: 'Date' }))
      await user.click(screen.getByRole('button', { name: 'Next month' }))
      await user.click(screen.getByRole('button', { name: /January 5, 2027/ }))
      await save(user)

      expect(screen.getByText('While it repeats, keep the date in December.')).toBeInTheDocument()
      expect(ledger().recurrences).toEqual([RENT])
    })
  })

  describe('Add details — card and note', () => {
    beforeEach(() => {
      useCatalogStore.setState({ creditCards: [NUBANK] })
    })

    async function fillExpense(user: ReturnType<typeof render>['user']) {
      await user.type(screen.getByTestId('entry-amount'), '200')
      await pick(user, 'Category', 'Groceries')
      await user.type(screen.getByTestId('entry-name'), 'Gift')
    }

    it('starts closed, listing what it holds, with its fields out of reach', () => {
      renderForm()

      const toggle = screen.getByTestId('entry-details-toggle')
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(toggle).toHaveTextContent('Add details · card, installments, note')
      // `inert` takes the closed section's fields out of the tab order.
      expect(screen.getByLabelText('Note · optional').closest('[inert]')).not.toBeNull()
    })

    it('saves an expense on a card with a note, and summarises them once closed', async () => {
      const { user } = renderForm()
      await fillExpense(user)

      await user.click(screen.getByTestId('entry-details-toggle'))
      expect(screen.getByTestId('entry-details-toggle')).toHaveTextContent('Hide details')
      expect(screen.getByRole('combobox', { name: 'Card' })).toHaveTextContent('No card')
      await pick(user, 'Card', 'Nubank')
      await user.type(screen.getByLabelText('Note · optional'), '  For Ana  ')
      await user.click(screen.getByTestId('entry-details-toggle'))
      expect(screen.getByTestId('entry-details-summary')).toHaveTextContent(
        '· Nubank · with a note',
      )
      await save(user)

      expect(ledger().expenses[DECEMBER]).toEqual([
        expect.objectContaining({ name: 'Gift', cardId: 'nubank', description: 'For Ana' }),
      ])
    })

    it('offers only the note for income, and hides Card when no card exists', async () => {
      const { user } = renderForm()
      await user.click(screen.getByText('Income'))
      expect(screen.getByTestId('entry-details-toggle')).toHaveTextContent('Add details · note')

      useCatalogStore.setState({ creditCards: [] })
      await user.click(screen.getByText('Expense'))
      expect(screen.getByTestId('entry-details-toggle')).toHaveTextContent('Add details · note')
    })

    it('does not save a card picked before switching to income', async () => {
      const { user } = renderForm()
      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'Nubank')
      await user.click(screen.getByText('Income'))
      await user.type(screen.getByTestId('entry-amount'), '9800')
      await pick(user, 'Category', 'Salary')
      await user.type(screen.getByTestId('entry-name'), 'Salary')
      await save(user)

      const [income] = ledger().incomes[DECEMBER] ?? []
      expect(income).toBeDefined()
      expect(income).not.toHaveProperty('cardId')
    })

    it('opens a stored entry with its card and note, and "No card" takes the card away', async () => {
      const entry = makeExpense({
        id: 'gift' as Uuid,
        month: DECEMBER,
        date: '2026-12-10' as IsoDate,
        cardId: NUBANK.id,
        description: 'For Ana',
      })
      useLedgerStore.setState({ expenses: { [DECEMBER]: [entry] } })
      const { user } = renderForm(entryTarget(entry))

      expect(screen.getByTestId('entry-details-summary')).toHaveTextContent(
        '· Nubank · with a note',
      )
      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'No card')
      await save(user)

      const [saved] = ledger().expenses[DECEMBER] ?? []
      expect(saved).not.toHaveProperty('cardId')
      expect(saved).toMatchObject({ description: 'For Ana' })
    })

    it('"Only <month>" that drops a rule’s card clears it with null, keeping the row the rule’s', async () => {
      const phone = makeRecurrence({
        id: 'phone' as Uuid,
        startMonth: m('2026-07'),
        template: {
          name: 'Phone',
          day: 5,
          amount: cents(9900),
          categoryId: HOUSING,
          cardId: NUBANK.id,
        },
      })
      useLedgerStore.setState({ recurrences: [phone] })
      const { user } = renderForm(ruleTarget(phone, DECEMBER))

      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'No card')
      await save(user)
      const scope = screen.getByRole('alertdialog')
      await user.click(within(scope).getByRole('button', { name: 'Only December' }))

      expect(ledger().recurrences).toEqual([
        { ...phone, exceptions: { [DECEMBER]: { override: { cardId: null } } } },
      ])
      expect(ledger().expenses[DECEMBER] ?? []).toEqual([])
    })
  })
  describe('Parcelado', () => {
    beforeEach(() => {
      useCatalogStore.setState({ creditCards: [NUBANK] })
    })

    it('offers Payment only once a card is picked, and saves an installment plan', async () => {
      const { user } = renderForm()
      await user.type(screen.getByTestId('entry-amount'), '200')
      await pick(user, 'Category', 'Groceries')
      await user.type(screen.getByTestId('entry-name'), 'Laptop')
      await user.click(screen.getByTestId('entry-details-toggle'))
      expect(screen.queryByTestId('entry-payment')).toBeNull()

      await pick(user, 'Card', 'Nubank')
      await user.click(screen.getByText('In installments'))
      expect(screen.getByLabelText('Installment amount')).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Installments' })).toHaveTextContent('12×')
      expect(screen.getByTestId('entry-installment-hint')).toHaveTextContent(
        '12 × R$200.00 = R$2,400.00. Last in Nov 2027.',
      )

      await pick(user, 'Installments', '10×')
      await user.click(screen.getByTestId('entry-details-toggle'))
      expect(screen.getByTestId('entry-details-summary')).toHaveTextContent('· Nubank · 10×')
      await save(user)

      expect(usePlanningStore.getState().installments).toEqual([
        expect.objectContaining({
          name: 'Laptop',
          cardId: 'nubank',
          categoryId: 'groceries',
          day: 16,
          totalInstallments: 10,
          amountPerInstallment: 20000,
          startMonth: '2026-12',
        }),
      ])
      expect(ledger().expenses[DECEMBER] ?? []).toEqual([])
      // Ten months from December 2026 end in September 2027, inside this horizon.
      expect(ledger().horizon).toBe('2027-12')
    })

    it('pushes the horizon out to cover a plan that ends past it', async () => {
      useLedgerStore.setState({ horizon: DECEMBER })
      const { user } = renderForm()
      await user.type(screen.getByTestId('entry-amount'), '200')
      await pick(user, 'Category', 'Groceries')
      await user.type(screen.getByTestId('entry-name'), 'Laptop')
      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'Nubank')
      await user.click(screen.getByText('In installments'))
      await save(user)
      expect(ledger().horizon).toBe('2027-11')
    })

    it('hides Payment while the entry repeats', async () => {
      const { user } = renderForm()
      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'Nubank')
      expect(screen.getByTestId('entry-payment')).toBeInTheDocument()
      await user.click(screen.getByText('Every month'))
      expect(screen.queryByTestId('entry-payment')).toBeNull()
    })

    describe('editing a plan', () => {
      const plan = makeInstallment({
        id: 'laptop' as Uuid,
        name: 'Laptop',
        cardId: NUBANK.id,
        categoryId: 'groceries' as CategoryId,
        startMonth: m('2026-10'),
        day: 10,
      })

      function planTarget(month: Month): EditTarget {
        const occurrence = installmentOccurrence(plan, month)
        if (occurrence === null) throw new Error('no occurrence')
        return {
          kind: 'expense',
          row: { source: 'installment', date: occurrence.date, occurrence },
        }
      }

      beforeEach(() => {
        usePlanningStore.setState({ installments: [plan], goals: [] })
      })

      it('saves a new name after another tab moved the plan to another card', async () => {
        const own: CreditCard = { ...NUBANK, id: plan.cardId }
        const other: CreditCard = { ...NUBANK, id: 'other' as CardId, name: 'Other', order: 1 }
        useCatalogStore.setState({ creditCards: [own, other] })
        const { user, onOpenChange } = renderForm(planTarget(DECEMBER))
        await user.type(screen.getByTestId('entry-name'), ' 2')
        act(() => {
          useCatalogStore.getState().deleteCard(own.id, other.id)
        })
        await save(user)

        expect(onOpenChange).toHaveBeenCalledWith(false)
        expect(usePlanningStore.getState().installments[0]).toMatchObject({
          name: `${plan.name} 2`,
          cardId: 'other',
        })
      })

      it('keeps it a plan: no Repeats, no Payment, no "No card"', async () => {
        const { user } = renderForm(planTarget(DECEMBER))
        expect(screen.queryByTestId('entry-repeat')).toBeNull()
        await user.click(screen.getByTestId('entry-details-toggle'))
        expect(screen.queryByTestId('entry-payment')).toBeNull()
        await user.click(screen.getByRole('combobox', { name: 'Card' }))
        expect(screen.queryByRole('option', { name: 'No card' })).toBeNull()
      })

      it('saves a new name with no warning', async () => {
        const { user, onOpenChange } = renderForm(planTarget(DECEMBER))
        await user.clear(screen.getByTestId('entry-name'))
        await user.type(screen.getByTestId('entry-name'), 'Notebook')
        await save(user)
        expect(screen.queryByTestId('entry-installment-past')).toBeNull()
        expect(usePlanningStore.getState().installments[0]?.name).toBe('Notebook')
        expect(onOpenChange).toHaveBeenCalledWith(false)
      })

      it('dates the hint from the plan’s start, not the month it is edited from', () => {
        renderForm(planTarget(DECEMBER))
        expect(screen.getByTestId('entry-installment-hint')).toHaveTextContent('Last in Sep 2027.')
      })

      it('saves a new amount with no warning when no month of the plan is past', async () => {
        usePlanningStore.setState({ installments: [{ ...plan, startMonth: DECEMBER }], goals: [] })
        const occurrence = installmentOccurrence({ ...plan, startMonth: DECEMBER }, DECEMBER)!
        const { user } = renderForm({
          kind: 'expense',
          row: { source: 'installment', date: occurrence.date, occurrence },
        })
        await user.clear(screen.getByTestId('entry-amount'))
        await user.type(screen.getByTestId('entry-amount'), '150')
        await save(user)
        expect(screen.queryByTestId('entry-installment-past')).toBeNull()
        expect(usePlanningStore.getState().installments[0]?.amountPerInstallment).toBe(15000)
      })

      it('warns before a new amount rewrites months already past', async () => {
        const { user } = renderForm(planTarget(DECEMBER))
        await user.clear(screen.getByTestId('entry-amount'))
        await user.type(screen.getByTestId('entry-amount'), '150')
        await save(user)

        const dialog = await screen.findByTestId('entry-installment-past')
        expect(within(dialog).getByText('Change all 12 installments?')).toBeInTheDocument()
        expect(usePlanningStore.getState().installments[0]?.amountPerInstallment).toBe(20000)

        await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
        await waitFor(() => expect(screen.queryByTestId('entry-installment-past')).toBeNull())
        expect(usePlanningStore.getState().installments[0]?.amountPerInstallment).toBe(20000)

        await save(user)
        await user.click(await screen.findByTestId('entry-installment-past-save'))
        expect(usePlanningStore.getState().installments[0]?.amountPerInstallment).toBe(15000)
      })
    })
  })

  describe('after another tab changed the data', () => {
    const MASTER: CreditCard = { ...NUBANK, id: 'master' as CardId, name: 'Master', order: 1 }
    const RENT = makeRecurrence({
      id: 'rent' as Uuid,
      startMonth: m('2026-07'),
      template: {
        name: 'Rent',
        day: 5,
        amount: 240000 as Cents,
        categoryId: 'housing' as CategoryId,
      },
    })

    beforeEach(() => {
      useToastStore.setState({ toasts: [] })
      useCatalogStore.setState({ creditCards: [NUBANK, MASTER] })
    })

    const lastToast = () => useToastStore.getState().toasts.at(-1)?.message
    const GONE = 'This item was changed or removed in another tab'

    it('closes and says so when the entry is gone', async () => {
      const entry = makeExpense({ month: DECEMBER, date: '2026-12-16' as IsoDate })
      useLedgerStore.setState({ expenses: { [DECEMBER]: [entry] } })
      const { user, onOpenChange } = renderForm(entryTarget(entry))
      await user.type(screen.getByTestId('entry-name'), ' again')
      act(() => {
        useLedgerStore.setState({ expenses: {} })
      })
      await save(user)

      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(lastToast()).toBe(GONE)
      expect(ledger().expenses).toEqual({})
    })

    it('closes and says so when the rule goes while the scope is asked', async () => {
      useLedgerStore.setState({ recurrences: [RENT] })
      const { user, onOpenChange } = renderForm(ruleTarget(RENT, DECEMBER))
      await user.type(screen.getByTestId('entry-name'), ' again')
      await save(user)
      act(() => {
        useLedgerStore.setState({ recurrences: [] })
      })
      await user.click(screen.getByRole('button', { name: 'Only December' }))

      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(lastToast()).toBe(GONE)
    })

    it.each([
      ['Master', 'master'],
      ['No card', undefined],
    ])('keeps the form open when only the card is gone, until %s is chosen', async (name, id) => {
      const { user, onOpenChange } = renderForm()
      await user.type(screen.getByTestId('entry-amount'), '10')
      await pick(user, 'Category', 'Groceries')
      await user.type(screen.getByTestId('entry-name'), 'Bread')
      await user.click(screen.getByTestId('entry-details-toggle'))
      await pick(user, 'Card', 'Nubank')
      await user.click(screen.getByTestId('entry-details-toggle'))
      act(() => {
        useCatalogStore.getState().deleteCard(NUBANK.id, MASTER.id)
      })
      await save(user)

      const card = screen.getByRole('combobox', { name: 'Card' })
      expect(card).toHaveAccessibleDescription(
        'This card was removed in another tab. Choose another.',
      )
      expect(card).toHaveTextContent('Choose a card')
      await waitFor(() => expect(card).toHaveFocus())
      // Closed over the error, the section opens again on the next refusal.
      await user.click(screen.getByTestId('entry-details-toggle'))
      await save(user)
      expect(screen.getByTestId('entry-details-toggle')).toHaveAttribute('aria-expanded', 'true')
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(ledger().expenses).toEqual({})
      expect(useToastStore.getState().toasts).toEqual([])

      await pick(user, 'Card', name)
      await save(user)
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(ledger().expenses[DECEMBER]?.[0]?.cardId).toBe(id)
    })

    it('keeps the form open when the category goes while the scope is asked', async () => {
      useLedgerStore.setState({ recurrences: [RENT] })
      const { user, onOpenChange } = renderForm(ruleTarget(RENT, DECEMBER))
      await pick(user, 'Category', 'Groceries')
      await save(user)
      act(() => {
        useCatalogStore.getState().deleteCategory('groceries' as CategoryId)
      })
      await user.click(screen.getByRole('button', { name: 'Only December' }))

      expect(onOpenChange).not.toHaveBeenCalled()
      expect(screen.getByText('Choose a category.')).toBeInTheDocument()
      expect(ledger().recurrences).toEqual([RENT])
    })
  })
})
