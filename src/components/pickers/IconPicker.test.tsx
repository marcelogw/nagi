import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import { IconPicker } from './IconPicker'

const ICONS = ['tag', 'shopping-cart', 'car']

function renderPicker(value = 'tag', onChange = vi.fn()) {
  return {
    onChange,
    ...render(
      <IconPicker
        iconNames={ICONS}
        value={value}
        onChange={onChange}
        label="Icon"
        searchPlaceholder="Search icon…"
        emptyMessage="No icon found."
      />,
    ),
  }
}

describe('IconPicker', () => {
  it('renders one button per icon', () => {
    renderPicker()

    expect(screen.getAllByRole('button')).toHaveLength(ICONS.length)
  })

  it('marks the selected icon as pressed', () => {
    renderPicker('shopping-cart')

    expect(screen.getByRole('button', { name: 'Shopping cart' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('reports the clicked icon', async () => {
    const { onChange, user } = renderPicker()

    await user.click(screen.getByRole('button', { name: 'Car' }))

    expect(onChange).toHaveBeenCalledWith('car')
  })

  it('filters by the search query', async () => {
    const { user } = renderPicker()

    await user.type(screen.getByRole('textbox', { name: 'Icon' }), 'cart')

    expect(screen.getByRole('button', { name: 'Shopping cart' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Car' })).not.toBeInTheDocument()
  })

  it('searches the name in the reader’s language, accents aside', async () => {
    const { user } = render(
      <IconPicker
        iconNames={['bus', 'car']}
        value="car"
        onChange={() => {}}
        label="Ícone"
        searchPlaceholder="Buscar ícone…"
        emptyMessage="Nenhum ícone encontrado."
      />,
      { locale: 'pt-BR' },
    )

    await user.type(screen.getByRole('textbox', { name: 'Ícone' }), 'onibus')

    expect(screen.getByRole('button', { name: 'Ônibus' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Carro' })).not.toBeInTheDocument()
  })

  it('finds a hyphenated name typed without its hyphen', async () => {
    const { user } = render(
      <IconPicker
        iconNames={['wifi', 'car']}
        value="car"
        onChange={() => {}}
        label="Icon"
        searchPlaceholder="Search icon…"
        emptyMessage="No icon found."
      />,
    )

    await user.type(screen.getByRole('textbox', { name: 'Icon' }), 'wifi')

    expect(screen.getByRole('button', { name: 'Wi-Fi' })).toBeInTheDocument()
  })

  it('shows the empty message when nothing matches', async () => {
    const { user } = renderPicker()

    await user.type(screen.getByRole('textbox', { name: 'Icon' }), 'zzz')

    expect(screen.getByText('No icon found.')).toBeInTheDocument()
  })

  it('drops a name lucide-react cannot resolve instead of rendering an empty slot', () => {
    render(
      <IconPicker
        iconNames={['tag', 'not-a-real-icon']}
        value="tag"
        onChange={() => {}}
        label="Icon"
        searchPlaceholder="Search icon…"
        emptyMessage="No icon found."
      />,
    )

    expect(screen.getAllByRole('button')).toHaveLength(1)
  })

  it('moves focus with the arrow keys', async () => {
    const { user } = renderPicker()

    screen.getByRole('button', { name: 'Tag' }).focus()
    await user.keyboard('{ArrowRight}')

    expect(screen.getByRole('button', { name: 'Shopping cart' })).toHaveFocus()
  })

  it('draws no search field when it is not searchable, and steps down a row of ten', async () => {
    const { user } = render(
      <IconPicker
        iconNames={[
          'tag',
          'car',
          'bus',
          'cat',
          'coffee',
          'film',
          'fuel',
          'gift',
          'pill',
          'plane',
          'shirt',
        ]}
        value="tag"
        onChange={vi.fn()}
        label="Icon"
        columns={10}
        searchable={false}
      />,
    )
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tag' }))
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: 'T-shirt' })).toHaveFocus()
  })
})
