import { House } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import type { Cents } from '@/domain/money'
import { render, screen, within } from '@/test/render'
import { ListRow } from './ListRow'

const rent = {
  icon: <House />,
  title: 'Rent',
  meta: 'Jul 5 · Housing',
  amount: -180000 as Cents,
}

/** The hover/swipe strip — the `…` menu trigger lives outside it. */
const strip = () => within(document.querySelector<HTMLElement>('[data-slot="list-row-actions"]')!)

describe('ListRow', () => {
  it('renders the title, the meta line and the amount', () => {
    const { container } = render(<ListRow {...rent} />)

    expect(screen.getByText('Rent')).toBeInTheDocument()
    expect(screen.getByText('Jul 5 · Housing')).toBeInTheDocument()
    expect(container).toHaveTextContent('-R$1,800.00')
  })

  it('has no action and no menu unless a handler asks for one', () => {
    render(<ListRow {...rent} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(document.querySelector('[data-slot="list-row-actions"]')).toBeNull()
  })

  it('orders the actions info → edit → delete, whatever order the props come in', () => {
    render(<ListRow {...rent} onDelete={vi.fn()} onEdit={vi.fn()} onInfo={vi.fn()} />)

    expect(
      strip()
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Details of Rent', 'Edit Rent', 'Delete Rent'])
  })

  it('renders only the actions it has handlers for', () => {
    render(<ListRow {...rent} onEdit={vi.fn()} />)

    expect(strip().getAllByRole('button')).toHaveLength(1)
    expect(strip().getByRole('button', { name: 'Edit Rent' })).toBeInTheDocument()
  })

  it('calls each handler from its own button', async () => {
    const onInfo = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()
    const { user } = render(
      <ListRow {...rent} onInfo={onInfo} onEdit={onEdit} onDelete={onDelete} />,
    )

    await user.click(strip().getByRole('button', { name: 'Details of Rent' }))
    await user.click(strip().getByRole('button', { name: 'Edit Rent' }))
    await user.click(strip().getByRole('button', { name: 'Delete Rent' }))

    expect(onInfo).toHaveBeenCalledOnce()
    expect(onEdit).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()
  })

  it('scrolls the swipe reveal shut once an action runs', async () => {
    const scrollTo = vi.spyOn(Element.prototype, 'scrollTo')
    const { user } = render(<ListRow {...rent} onEdit={vi.fn()} />)

    await user.click(strip().getByRole('button', { name: 'Edit Rent' }))

    expect(scrollTo).toHaveBeenCalledWith({ left: 0 })
    const [row] = scrollTo.mock.contexts
    expect(row).toHaveAttribute('data-slot', 'list-row')
    scrollTo.mockRestore()
  })

  it('names the actions in the reader locale', () => {
    render(<ListRow {...rent} onInfo={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />, {
      locale: 'pt-BR',
    })

    expect(
      strip()
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label')),
    ).toEqual(['Detalhes de Rent', 'Editar Rent', 'Excluir Rent'])
  })

  it('draws delete in the danger family, never coral', () => {
    render(<ListRow {...rent} onDelete={vi.fn()} />)

    const remove = strip().getByRole('button', { name: 'Delete Rent' })
    expect(remove.className).toMatch(/danger/)
    expect(remove.className).not.toMatch(/coral/)
  })

  it('swipes in 44px per action on a coarse pointer', () => {
    render(<ListRow {...rent} onInfo={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />)

    for (const button of strip().getAllByRole('button')) {
      expect(button).toHaveClass('pointer-coarse:w-touch')
    }
  })

  it('reveals the actions on focus as well as on hover, so the keyboard never tabs into invisible buttons', () => {
    render(<ListRow {...rent} onEdit={vi.fn()} />)

    const actions = document.querySelector('[data-slot="list-row-actions"]')!
    expect(actions).toHaveClass('pointer-fine:group-focus-within:opacity-100')
    expect(actions).toHaveClass('pointer-fine:group-hover:opacity-100')
  })

  it('offers the same actions through the … menu, in order, delete in danger', async () => {
    const onInfo = vi.fn()
    const onDelete = vi.fn()
    const { user } = render(
      <ListRow {...rent} onInfo={onInfo} onEdit={vi.fn()} onDelete={onDelete} />,
    )

    await user.click(screen.getByRole('button', { name: 'Actions for Rent' }))

    const items = screen.getAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual(['Details', 'Edit', 'Delete'])
    expect(items[2]).toHaveClass('text-danger-text')

    await user.click(items[2]!)
    expect(onDelete).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('opens the … menu from the keyboard', async () => {
    const onInfo = vi.fn()
    const { user } = render(<ListRow {...rent} onInfo={onInfo} />)

    screen.getByRole('button', { name: 'Actions for Rent' }).focus()
    await user.keyboard('{Enter}')
    await user.keyboard('{Enter}')

    expect(onInfo).toHaveBeenCalledOnce()
  })

  it('announces the recurring marker and the installment position, not just their glyphs', () => {
    render(<ListRow {...rent} recurring installment={{ number: 3, total: 12 }} />)

    expect(screen.getByText('Recurring')).toHaveClass('sr-only')
    expect(screen.getByText('Installment 3 of 12')).toHaveClass('sr-only')
    expect(screen.getByText('3/12')).toHaveAttribute('aria-hidden', 'true')
  })

  it('colours a signed positive amount as income', () => {
    render(<ListRow {...rent} amount={650000 as Cents} signed />)

    expect(screen.getByText('+R$6,500', { exact: false })).toHaveClass('text-success-text')
  })

  it('colours an unsigned amount as income when told to', () => {
    render(<ListRow {...rent} amount={650000 as Cents} amountTone="income" />)

    const amount = screen.getByText('R$6,500', { exact: false })
    expect(amount).toHaveClass('text-success-text')
    expect(amount).not.toHaveTextContent('+')
  })

  it.each([
    [false, 'text-body'],
    [true, 'text-caption'],
  ])('dense=%s sets the meta line in %s', (dense, role) => {
    render(<ListRow {...rent} dense={dense} />)

    expect(screen.getByText('Jul 5 · Housing')).toHaveClass(role)
  })
})
