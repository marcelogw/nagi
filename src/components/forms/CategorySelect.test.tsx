import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { Category, CategoryId, CategoryType } from '@/domain/entities'
import { render, screen, within } from '@/test/render'
import { CategorySelect } from './CategorySelect'

type HarnessProps = {
  initial?: CategoryId | null
  type?: CategoryType
  categories?: readonly Category[]
}

function Harness({ initial = null, type, categories = DEFAULT_CATEGORIES }: HarnessProps) {
  const [value, setValue] = useState<CategoryId | null>(initial)

  return (
    <>
      <CategorySelect
        label="Category"
        categories={categories}
        value={value}
        onChange={setValue}
        type={type}
      />
      <output>{value ?? 'none'}</output>
    </>
  )
}

const trigger = () => screen.getByRole('combobox', { name: 'Category' })

describe('CategorySelect', () => {
  it('labels its trigger and shows the placeholder while nothing is chosen', () => {
    render(<Harness />)

    expect(trigger()).toHaveTextContent('Choose a category')
  })

  it('marks itself invalid and announces an error', () => {
    render(
      <CategorySelect
        label="Category"
        categories={DEFAULT_CATEGORIES}
        value={null}
        onChange={() => {}}
        error="Choose a category."
      />,
    )

    const trigger = screen.getByRole('combobox', { name: 'Category' })
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveAccessibleDescription('Choose a category.')
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a category.')
  })

  it('shows the chosen category by its translated label', () => {
    render(<Harness initial={'groceries' as CategoryId} />, { locale: 'pt-BR' })

    expect(trigger()).toHaveTextContent('Mercado')
  })

  it('prefers a custom label over the default one', () => {
    const custom = DEFAULT_CATEGORIES.map((category) =>
      category.id === 'groceries' ? { ...category, customLabel: 'Feira' } : category,
    )
    render(<Harness initial={'groceries' as CategoryId} categories={custom} />)

    expect(trigger()).toHaveTextContent('Feira')
  })

  it('draws a category without an icon as its tint alone, still named', async () => {
    const bare = DEFAULT_CATEGORIES.map((category) =>
      category.id === 'groceries' ? { ...category, icon: null } : category,
    )
    const { user } = render(<Harness initial={'groceries' as CategoryId} categories={bare} />)

    expect(trigger()).toHaveTextContent('Groceries')
    expect(trigger().querySelector('svg:not(.lucide-chevron-down)')).toBeNull()

    await user.click(trigger())
    expect(screen.getByRole('option', { name: 'Groceries' })).toBeInTheDocument()
  })

  it('groups the menu by category type, income → expense → savings', async () => {
    const { user } = render(<Harness />)

    await user.click(trigger())

    const groups = screen.getAllByRole('group')
    expect(groups.map((group) => group.firstElementChild?.textContent)).toEqual([
      'Income',
      'Expenses',
      'Savings',
    ])
    expect(within(groups[0]!).getByRole('option', { name: 'Salary' })).toBeInTheDocument()
    expect(within(groups[1]!).getByRole('option', { name: 'Groceries' })).toBeInTheDocument()
    expect(within(groups[2]!).getByRole('option', { name: 'Reserve' })).toBeInTheDocument()
  })

  it('lists every category exactly once', async () => {
    const { user } = render(<Harness />)

    await user.click(trigger())

    expect(screen.getAllByRole('option')).toHaveLength(DEFAULT_CATEGORIES.length)
  })

  it('scopes the menu to one type when asked', async () => {
    const { user } = render(<Harness type="savings" />)

    await user.click(trigger())

    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.queryByRole('option', { name: 'Salary' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Reserve' })).toBeInTheDocument()
  })

  it('translates the group headings', async () => {
    const { user } = render(<Harness />, { locale: 'pt-BR' })

    await user.click(trigger())

    expect(
      screen.getAllByRole('group').map((group) => group.firstElementChild?.textContent),
    ).toEqual(['Entradas', 'Despesas', 'Guardou'])
  })

  it('picks a category on click and closes', async () => {
    const { user } = render(<Harness />)

    await user.click(trigger())
    await user.click(screen.getByRole('option', { name: 'Transport' }))

    expect(screen.getByRole('status')).toHaveTextContent('transport')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger()).toHaveTextContent('Transport')
  })

  it('marks the chosen option as selected', async () => {
    const { user } = render(<Harness initial={'health' as CategoryId} />)

    await user.click(trigger())

    expect(screen.getByRole('option', { name: 'Health' })).toHaveAttribute('aria-selected', 'true')
  })

  it('is reachable and operable from the keyboard alone', async () => {
    const { user } = render(<Harness />)

    await user.tab()
    expect(trigger()).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.keyboard('{ArrowDown}{Enter}')

    expect(screen.getByRole('status')).not.toHaveTextContent('none')
    expect(trigger()).toHaveFocus()
  })
})
