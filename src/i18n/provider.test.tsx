import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { useTranslations } from 'use-intl'
import { render, screen, waitFor } from '@/test/render'
import { useSettingsStore } from '@/stores/settings-store'
import { LOCALES } from './locales'
import { AppIntlProvider } from './provider'

/** A key the product actually renders — a fixture-only key would be a dead string. */
function NavLabel() {
  const t = useTranslations('nav')

  return <p>{t('dashboard')}</p>
}

describe('AppIntlProvider', () => {
  beforeEach(() => {
    useSettingsStore.setState({ locale: 'en' })
  })
  afterEach(() => vi.restoreAllMocks())

  // First in the file: a catalogue is kept once loaded, and these need it absent.
  it('draws nothing before the first language, then keeps it until the next arrives', async () => {
    let arrive = () => {}
    const load = LOCALES[1].load
    vi.spyOn(LOCALES[1], 'load').mockReturnValue(
      new Promise((resolve) => (arrive = () => resolve(load()))),
    )
    document.documentElement.lang = ''
    render(
      <AppIntlProvider>
        <NavLabel />
      </AppIntlProvider>,
    )
    expect(document.querySelector('p')).toBeNull()
    const paragraph = await screen.findByText('Dashboard')

    act(() => useSettingsStore.getState().setLocale('pt-BR'))
    expect(paragraph).toHaveTextContent('Dashboard')
    expect(document.documentElement).toHaveAttribute('lang', 'en')

    act(() => arrive())
    await waitFor(() => expect(paragraph).toHaveTextContent('Painel'))
    expect(document.documentElement).toHaveAttribute('lang', 'pt-BR')
  })

  it('follows the store, and swaps the copy without remounting', async () => {
    render(
      <AppIntlProvider>
        <NavLabel />
      </AppIntlProvider>,
    )
    const paragraph = await screen.findByText('Dashboard')

    act(() => {
      useSettingsStore.getState().setLocale('pt-BR')
    })

    // The same DOM node, retranslated. A held reference is what distinguishes a
    // re-render from a remount — and a remount is what a page reload would look
    // like from here, which is precisely what a language switch must not do.
    await waitFor(() => expect(paragraph).toHaveTextContent('Painel'))
  })

  it('names the language on the document, at the start and on every switch', async () => {
    document.documentElement.lang = 'en'
    useSettingsStore.setState({ locale: 'pt-BR' })
    render(
      <AppIntlProvider>
        <NavLabel />
      </AppIntlProvider>,
    )
    await waitFor(() => expect(document.documentElement).toHaveAttribute('lang', 'pt-BR'))

    act(() => {
      useSettingsStore.getState().setLocale('en')
    })
    await waitFor(() => expect(document.documentElement).toHaveAttribute('lang', 'en'))
  })
})
