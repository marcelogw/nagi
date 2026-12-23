import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { Timestamp } from '@/domain/date'
import type { CategoryId } from '@/domain/entities'
import type { Month } from '@/domain/month'
import { makeExpense } from '@/domain/testing/fixtures'
import { CURRENCIES } from '@/i18n/currencies'
import { LOCALES } from '@/i18n/locales'
import { toJson } from '@/persistence/export'
import { indexedDbAdapter } from '@/persistence/db'
import { currentSnapshot, importBackup } from '@/stores/backup'
import { useCatalogStore } from '@/stores/catalog-store'
import { LEDGER_STORAGE_KEY, LEDGER_STORE_VERSION, useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { renderRoute, screen, waitFor, within } from '@/test/render'

const AUGUST = '2026-08' as Month
/** Local parts, so "today" does not depend on the machine's timezone. */
const NOW = new Date(2026, 11, 22, 8, 14)

const ledgerWith = (name: string) => ({
  incomes: {},
  expenses: { [AUGUST]: [makeExpense({ name })] },
  savingsEntries: {},
  recurrences: [],
  horizon: '2026-12' as Month,
})
const names = () => (useLedgerStore.getState().expenses[AUGUST] ?? []).map(({ name }) => name)

/** What the browser was handed to save: the file's name and text. */
let downloads: { name: string; blob: Blob }[]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  useCatalogStore.setState({ categories: [...DEFAULT_CATEGORIES], creditCards: [] })
  usePlanningStore.setState({ installments: [], goals: [] })
  useLedgerStore.setState(ledgerWith('On this device'))
  useSettingsStore.setState({ lastExportedAt: null })
  useToastStore.setState({ toasts: [] })

  downloads = []
  let blob: Blob
  // jsdom has neither, and following the link is the browser's part.
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (given: Blob) => {
        blob = given
        return 'blob:backup'
      },
      revokeObjectURL: () => {},
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, blob })
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function backupOf(name: string): File {
  const mine = useLedgerStore.getState()
  useLedgerStore.setState(ledgerWith(name))
  const text = toJson(currentSnapshot())
  useLedgerStore.setState({ expenses: mine.expenses })
  return new File([text], 'nagi-2026-12-22.json', { type: 'application/json' })
}

describe('theme, language and currency', () => {
  beforeEach(() => useSettingsStore.setState({ locale: 'en', currency: 'BRL', theme: 'light' }))
  afterEach(() => useSettingsStore.setState({ locale: 'en', currency: 'BRL', theme: 'system' }))

  it('offers the three themes, and applies the one chosen', async () => {
    const { user } = await renderRoute('/settings')
    expect(screen.getByRole('radio', { name: 'Light' })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')

    await user.click(screen.getByRole('radio', { name: 'System' }))
    expect(useSettingsStore.getState().theme).toBe('system')
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('lists every language in itself', async () => {
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByRole('combobox', { name: 'Language' }))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(
      LOCALES.map(({ name }) => name),
    )
    expect(screen.getByRole('option', { name: 'Português (Brasil)' })).toHaveAttribute(
      'lang',
      'pt-BR',
    )
  })

  it('says so when a language cannot be downloaded, and keeps the one it had', async () => {
    const load = vi.spyOn(LOCALES[1], 'load').mockRejectedValueOnce(new TypeError('offline'))
    const { user } = await renderRoute('/settings')
    const language = screen.getByRole('combobox', { name: 'Language' })
    const choose = async () => {
      await user.click(language)
      await user.click(screen.getByRole('option', { name: 'Português (Brasil)' }))
    }

    await choose()
    expect(await screen.findByText("Couldn't change the language")).toBeInTheDocument()
    expect(language).toHaveTextContent('English')
    expect(useSettingsStore.getState().locale).toBe('en')

    await choose()
    await waitFor(() => expect(useSettingsStore.getState().locale).toBe('pt-BR'))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('changes the currency and leaves the language alone', async () => {
    const { user } = await renderRoute('/settings')
    const currency = screen.getByRole('combobox', { name: 'Currency' })
    expect(currency).toHaveTextContent('Brazilian Real — R$ (BRL)')

    await user.click(currency)
    expect(screen.getAllByRole('option')).toHaveLength(CURRENCIES.length)
    await user.click(screen.getByRole('option', { name: /Euro/ }))
    expect(currency).toHaveTextContent('Euro — € (EUR)')
    expect(useSettingsStore.getState()).toMatchObject({ currency: 'EUR', locale: 'en' })
  })
})

describe('exporting', () => {
  it('saves everything under the local day, and says when', async () => {
    const { user } = await renderRoute('/settings')
    expect(screen.getByText('No file yet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export data' }))

    expect(downloads.map(({ name }) => name)).toEqual(['nagi-2026-12-22.json'])
    expect(await downloads[0]!.blob.text()).toBe(toJson(currentSnapshot()))
    expect(screen.getByText(/^Last file: today, 0?8:14/)).toBeInTheDocument()
  })

  it('gives the day in full once it is not today', async () => {
    useSettingsStore.setState({
      lastExportedAt: new Date(2026, 11, 20, 8, 14).toISOString() as Timestamp,
    })
    await renderRoute('/settings')
    expect(screen.getByText(/^Last file: Dec 20, 2026, 0?8:14/)).toBeInTheDocument()
  })
})

describe('what a backup promises', () => {
  const snapshotOf = (name: string) =>
    JSON.parse(toJson({ ...currentSnapshot(), ...ledgerWith(name) }))

  it('says so when the file would not import, and keeps the data', async () => {
    useLedgerStore.setState({
      expenses: { [AUGUST]: [makeExpense({ name: 'Orphan', categoryId: 'gone' as CategoryId })] },
    })
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByRole('button', { name: 'Export data' }))
    expect(await screen.findByText('Exported, but with a problem')).toBeInTheDocument()
    expect(downloads).toHaveLength(1)
    expect(screen.getByText('No file yet')).toBeInTheDocument()

    const good = JSON.stringify(snapshotOf('From the file'))
    await user.upload(screen.getByTestId('backup-file'), new File([good], 'b.json'))
    await user.click(await screen.findByTestId('import-export-first'))
    expect(names()).toEqual(['Orphan'])
  })

  it('changes nothing when the device cannot store the import', async () => {
    vi.spyOn(indexedDbAdapter, 'setItems').mockRejectedValue(new Error('quota'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await importBackup(snapshotOf('From the file'))).toMatchObject({ reason: 'not-saved' })
    expect(names()).toEqual(['On this device'])
  })

  it('stores all three halves before it reports success', async () => {
    await importBackup(snapshotOf('From the file'))
    const ledger = JSON.parse((await indexedDbAdapter.getItem(LEDGER_STORAGE_KEY)) ?? '{}')
    expect(ledger.version).toBe(LEDGER_STORE_VERSION)
    expect(ledger.state.expenses[AUGUST][0].name).toBe('From the file')
  })

  it('undoes nothing once the data has changed, or been imported over', async () => {
    const first = await importBackup(snapshotOf('First'))
    const second = await importBackup(snapshotOf('Second'))
    if (!first.ok || !second.ok) throw new Error('refused')
    expect(await first.undo()).toBe(false)
    expect(names()).toEqual(['Second'])
    expect(await second.undo()).toBe(true)
    expect(names()).toEqual(['First'])
    useLedgerStore.setState(ledgerWith('Edited'))
    expect(await first.undo()).toBe(false)
    expect(names()).toEqual(['Edited'])
  })
})

describe('importing', () => {
  const importButton = () => screen.getByRole('button', { name: 'Import data' })
  const choose = async (user: { upload: (el: HTMLElement, f: File) => Promise<void> }, f: File) =>
    user.upload(screen.getByTestId('backup-file'), f)

  it('asks first, and cancelling changes nothing', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, backupOf('From the file'))

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Replace the data on this device?',
    })
    expect(names()).toEqual(['On this device'])
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(names()).toEqual(['On this device'])
    expect(downloads).toEqual([])
  })

  it('exports what is here before replacing it, when asked to', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, backupOf('From the file'))
    await user.click(await screen.findByTestId('import-export-first'))

    expect(downloads).toHaveLength(1)
    expect(await downloads[0]!.blob.text()).toContain('On this device')
    await waitFor(() => expect(names()).toEqual(['From the file']))
  })

  it('replaces without a file, and Undo puts everything back', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, backupOf('From the file'))
    await user.click(await screen.findByTestId('import-only'))
    expect(downloads).toEqual([])
    await waitFor(() => expect(names()).toEqual(['From the file']))

    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(names()).toEqual(['On this device']))
  })

  it('has nothing to export first on an empty device', async () => {
    const file = backupOf('From the file')
    useLedgerStore.setState({ expenses: {} })
    const { user } = await renderRoute('/settings')
    await choose(user, file)

    expect(await screen.findByRole('alertdialog', { name: 'Import this backup?' })).toBeVisible()
    expect(screen.queryByTestId('import-export-first')).toBeNull()
    await user.click(screen.getByTestId('import-only'))
    await waitFor(() => expect(names()).toEqual(['From the file']))
  })

  it('refuses a file it cannot read, says why, and takes the message back on a good one', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, new File(['{}'], 'other.json', { type: 'application/json' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This file is not a complete Nagi backup. Nothing on this device was changed.',
    )
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(names()).toEqual(['On this device'])

    await choose(user, backupOf('From the file'))
    await screen.findByRole('alertdialog')
    await waitFor(() => expect(screen.queryByTestId('backup-error')).toBeNull())
  })

  it('opens the file picker from the button', async () => {
    const { user } = await renderRoute('/settings')
    const open = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    await user.click(importButton())
    expect(open).toHaveBeenCalledOnce()
  })
})
