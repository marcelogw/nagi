import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@/test/render'
import type { HexColor } from '@/domain/entities'
import type { Cents } from '@/domain/money'
import { useSettingsStore } from '@/stores/settings-store'
import { CardFormDialog } from './CardFormDialog'

const BLANK = { name: '', color: 'oklch(0.64 0.10 168)' as HexColor, limit: null }

describe('CardFormDialog', () => {
  beforeEach(() => {
    useSettingsStore.setState({ currency: 'BRL' })
  })

  it('renders as a dialog with a title matching the mode', () => {
    render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={BLANK}
        onSubmit={() => {}}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'New card' })).toBeInTheDocument()
  })

  it('seeds the form from initialValues in edit mode, including a formatted limit', () => {
    render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="edit"
        initialValues={{
          name: 'Nubank',
          color: 'oklch(0.64 0.10 168)' as HexColor,
          limit: 500000 as Cents,
        }}
        onSubmit={() => {}}
      />,
    )

    expect(screen.getByRole('dialog', { name: 'Edit card' })).toBeInTheDocument()
    expect(screen.getByTestId('card-name')).toHaveValue('Nubank')
    expect(screen.getByTestId('card-limit')).toHaveValue('5,000.00')
  })

  it('disables submit until a name is typed, and submits with no limit', async () => {
    const onSubmit = vi.fn()
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={BLANK}
        onSubmit={onSubmit}
      />,
    )

    expect(screen.getByTestId('card-form-submit')).toBeDisabled()

    await user.type(screen.getByTestId('card-name'), 'Nubank')
    expect(screen.getByTestId('card-form-submit')).toBeEnabled()

    await user.click(screen.getByTestId('card-form-submit'))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Nubank', color: BLANK.color, limit: null })
  })

  it('parses a typed limit into Cents on submit', async () => {
    const onSubmit = vi.fn()
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={{ ...BLANK, name: 'Nubank' }}
        onSubmit={onSubmit}
      />,
    )

    await user.type(screen.getByTestId('card-limit'), '5000')
    await user.click(screen.getByTestId('card-form-submit'))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Nubank', color: BLANK.color, limit: 500000 })
  })

  it('refuses a limit that is not an amount instead of dropping it', async () => {
    const onSubmit = vi.fn()
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={{ ...BLANK, name: 'Nubank' }}
        onSubmit={onSubmit}
      />,
      { locale: 'pt-BR' },
    )

    await user.type(screen.getByTestId('card-limit'), '12.5')
    await user.tab()
    // Kept as typed, next to its error, so it can be fixed.
    expect(screen.getByTestId('card-limit')).toHaveValue('12.5')

    expect(screen.getByRole('alert')).toHaveTextContent('Digite um valor')
    expect(screen.getByTestId('card-form-submit')).toBeDisabled()
    expect(screen.getByTestId('card-limit')).toHaveAttribute('aria-invalid', 'true')
  })

  it('refuses a negative limit', async () => {
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={{ ...BLANK, name: 'Nubank' }}
        onSubmit={vi.fn()}
      />,
    )

    await user.type(screen.getByTestId('card-limit'), '-500')

    expect(screen.getByTestId('card-form-submit')).toBeDisabled()
  })

  it('reads a pt-BR thousands grouping as thousands', async () => {
    const onSubmit = vi.fn()
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={() => {}}
        mode="create"
        initialValues={{ ...BLANK, name: 'Nubank' }}
        onSubmit={onSubmit}
      />,
      { locale: 'pt-BR' },
    )

    await user.type(screen.getByTestId('card-limit'), '1.234')
    await user.click(screen.getByTestId('card-form-submit'))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Nubank', color: BLANK.color, limit: 123400 })
  })

  it('closes without submitting when cancelled', async () => {
    const onOpenChange = vi.fn()
    const onSubmit = vi.fn()
    const { user } = render(
      <CardFormDialog
        open
        onOpenChange={onOpenChange}
        mode="create"
        initialValues={{ ...BLANK, name: 'Nubank' }}
        onSubmit={onSubmit}
      />,
    )

    await user.click(screen.getByTestId('card-form-cancel'))

    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
