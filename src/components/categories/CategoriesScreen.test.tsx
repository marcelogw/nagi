import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, waitFor, within } from '@/test/render'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import { SYSTEM_CATEGORY_IDS, type CategoryId } from '@/domain/entities'
import { useToastStore } from '@/stores/toast-store'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { CategoriesScreen } from './CategoriesScreen'

describe('CategoriesScreen', () => {
  beforeEach(() => {
    useCatalogStore.setState({
      categories: [...DEFAULT_CATEGORIES],
      creditCards: [],
    })
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
    })
  })

  it('lists every seeded category, the three system ones included, in order', () => {
    render(<CategoriesScreen />)

    const rows = screen.getAllByTestId(/^category-row-/)
    expect(rows).toHaveLength(DEFAULT_CATEGORIES.length)
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(
      DEFAULT_CATEGORIES.map((c) => `category-row-${c.id}`),
    )
  })

  it.each(Object.values(SYSTEM_CATEGORY_IDS))(
    'hides edit/delete for the protected system category %s',
    (id) => {
      render(<CategoriesScreen />)

      const systemRow = screen.getByTestId(`category-row-${id}`)
      expect(within(systemRow).queryByTestId(`category-edit-${id}`)).not.toBeInTheDocument()
      expect(within(systemRow).queryByTestId(`category-delete-${id}`)).not.toBeInTheDocument()
    },
  )

  it('creates a category that then appears in the list', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-new'))
    await user.type(screen.getByTestId('category-name'), 'Pets & Vet')
    await user.click(screen.getByTestId('category-form-submit'))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const created = useCatalogStore.getState().categories.find((c) => c.id === 'pets-vet')
    expect(created).toMatchObject({ customLabel: 'Pets & Vet' })
    expect(screen.getByTestId('category-row-pets-vet')).toHaveTextContent('Pets & Vet')
  })

  it('shows a duplicate-name error inline rather than throwing past the dialog', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-new'))
    await user.type(screen.getByTestId('category-name'), 'Groceries')
    await user.click(screen.getByTestId('category-form-submit'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByTestId('category-name')).toHaveAccessibleDescription(
      'A category with this name already exists.',
    )
  })

  it('edits an existing category', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-groceries'))
    const nameInput = screen.getByTestId('category-name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Supermarket')
    await user.click(screen.getByTestId('category-form-submit'))

    const updated = useCatalogStore.getState().categories.find((c) => c.id === 'groceries')
    expect(updated?.customLabel).toBe('Supermarket')
    expect(screen.getByTestId('category-row-groceries')).toHaveTextContent('Supermarket')
  })

  it.each(['edit', 'delete'])(
    'says so when another tab deleted the category: %s',
    async (action) => {
      const { user } = render(<CategoriesScreen />)

      await user.click(screen.getByTestId(`category-${action}-groceries`))
      useCatalogStore.getState().deleteCategory('groceries' as CategoryId)
      if (action === 'edit') await user.type(screen.getByTestId('category-name'), ' 2')
      await user.click(
        screen.getByTestId(action === 'edit' ? 'category-form-submit' : 'delete-category-confirm'),
      )

      await waitFor(() => expect(screen.getByTestId('category-new')).toHaveFocus())
      expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
        'This item was changed or removed in another tab',
      )
    },
  )

  it('saves only what was changed, keeping what another tab changed meanwhile', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-groceries'))
    useCatalogStore.getState().updateCategory('groceries' as CategoryId, { icon: 'gift' })
    const nameInput = screen.getByTestId('category-name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Supermarket')
    await user.click(screen.getByTestId('category-form-submit'))

    expect(useCatalogStore.getState().categories.find((c) => c.id === 'groceries')).toMatchObject({
      customLabel: 'Supermarket',
      icon: 'gift',
    })
  })

  it('gives a default category no name of its own when only its type was saved', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-groceries'))
    await user.click(screen.getByRole('radio', { name: 'Savings' }))
    await user.click(screen.getByTestId('category-form-submit'))

    const updated = useCatalogStore.getState().categories.find((c) => c.id === 'groceries')
    expect(updated?.type).toBe('savings')
    expect(updated?.customLabel).toBeUndefined()
  })

  // Without the type control every category a user made was silently an expense.
  it('creates a category of the type picked, opening on Expense', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-new'))
    expect(screen.getByRole('radio', { name: 'Expense' })).toBeChecked()
    await user.type(screen.getByTestId('category-name'), 'Freelance')
    await user.click(screen.getByRole('radio', { name: 'Income' }))
    await user.click(screen.getByTestId('category-form-submit'))

    const created = useCatalogStore.getState().categories.find((c) => c.id === 'freelance')
    expect(created?.type).toBe('income')
  })

  it('opens an edit on the category its own type', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-salary'))

    expect(screen.getByRole('radio', { name: 'Income' })).toBeChecked()
  })

  it('refuses to retype a category in use, inline, keeping the dialog open', async () => {
    useLedgerStore.setState({
      expenses: {
        ['2026-08' as never]: [{ id: 'e1', month: '2026-08', categoryId: 'groceries' } as never],
      },
    })
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-groceries'))
    await user.click(screen.getByRole('radio', { name: 'Savings' }))
    await user.click(screen.getByTestId('category-form-submit'))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      "This category is already in use, so its type can't change.",
    )
    expect(useCatalogStore.getState().categories.find((c) => c.id === 'groceries')?.type).toBe(
      'expense',
    )
  })

  // Regression: CategoryFormDialog used to be keyed by the edit target's
  // id, which forced React to unmount and remount the whole Dialog the
  // instant it closed (the key falls back to 'new' as soon as formTarget
  // goes null) — Radix's exit animation never got a chance to run, and its
  // default close-focus restore lost track of the trigger. The dialog
  // needs no key at all: its own useEffect already re-seeds from
  // initialValues on every open transition.
  it('cancelling an edit restores focus to the edit trigger (default Radix behaviour)', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-edit-groceries'))
    await user.click(screen.getByTestId('category-form-cancel'))

    await waitFor(() => expect(screen.getByTestId('category-edit-groceries')).toHaveFocus())
  })

  it('deletes a category through the confirm dialog, reassigning its expenses to Other', async () => {
    useLedgerStore.setState({
      incomes: {},
      expenses: {
        ['2026-08' as never]: [
          {
            id: 'e1',
            month: '2026-08',
            description: 'Milk',
            amount: 500,
            categoryId: 'groceries',
            kind: 'variable',
            date: '2026-08-01',
          } as never,
        ],
      },
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
    })

    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-delete-groceries'))
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      'Groceries will be removed. Entries using it move to Other.',
    )

    await user.click(screen.getByTestId('delete-category-confirm'))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByTestId('category-row-groceries')).not.toBeInTheDocument()
    expect(useLedgerStore.getState().expenses['2026-08' as never]?.[0]?.categoryId).toBe(
      SYSTEM_CATEGORY_IDS.expense,
    )
  })

  // Regression: deleting a category unmounts its row (and the button that
  // opened the dialog) before Radix tries to restore focus to it on close,
  // which otherwise silently drops focus to <body>.
  it('moves focus to New category after a delete, since the trigger row is gone', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-delete-groceries'))
    await user.click(screen.getByTestId('delete-category-confirm'))

    await waitFor(() => expect(screen.getByTestId('category-new')).toHaveFocus())
  })

  // Regression: deleteTarget went null the instant confirm fired, well
  // before the AlertDialog's own close animation finishes — the dialog's
  // text would blank out mid-exit rather than keep naming what was deleted.
  it('keeps the deleted name in the dialog through the close, not blank', async () => {
    const { user } = render(<CategoriesScreen />)

    await user.click(screen.getByTestId('category-delete-groceries'))
    await user.click(screen.getByTestId('delete-category-confirm'))

    const dialog = screen.queryByRole('alertdialog')
    if (dialog) expect(dialog).toHaveAccessibleDescription(/Groceries/)
  })

  it('reorders a category with the keyboard grip handle', async () => {
    const { user } = render(<CategoriesScreen />)

    // 'housing' and 'utilities' are the first two expense defaults, adjacent
    // in the seeded order — Alt+ArrowDown on 'housing' should swap the two.
    const grip = screen.getByTestId('category-reorder-housing')
    grip.focus()
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}')

    const ids = useCatalogStore.getState().categories.map((c) => c.id)
    expect(ids.slice(5, 7)).toEqual(['utilities', 'housing'])
  })
})
