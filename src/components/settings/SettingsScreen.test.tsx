import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { IsoDate, Timestamp } from '@/domain/date'
import type { CardId, CategoryId, CreditCard } from '@/domain/entities'
import type { Uuid } from '@/domain/ids'
import type { Month } from '@/domain/month'
import {
  makeExpense,
  makeGoal,
  makeIncome,
  makeInstallment,
  makeRecurrence,
  makeSavingsEntry,
} from '@/domain/testing/fixtures'
import { CURRENCIES } from '@/i18n/currencies'
import * as i18n from '@/i18n/locales'
import { LOCALES } from '@/i18n/locales'
import { toJson } from '@/persistence/export'
import { indexedDbAdapter } from '@/persistence/db'
import { currentSnapshot, importBackup } from '@/stores/backup'
import { useCatalogStore } from '@/stores/catalog-store'
import { deleteEntries } from '@/stores/delete-entries'
import { LEDGER_STORAGE_KEY, LEDGER_STORE_VERSION, useLedgerStore } from '@/stores/ledger-store'
import { PLANNING_STORAGE_KEY, usePlanningStore } from '@/stores/planning-store'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { messagesFor } from '@/test/messages'
import { renderRoute, screen, waitFor, within } from '@/test/render'

const AUGUST = '2026-08' as Month
/** Local parts, so "today" does not depend on the machine's timezone. */
const NOW = new Date(2026, 11, 22, 8, 14)

const ledgerWith = (name: string) => ({
  incomes: {},
  expenses: { [AUGUST]: [makeExpense({ name })] },
  savingsEntries: {},
  cardBills: {},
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

  it('calls the switch off when the language on screen is chosen again', async () => {
    let arrive = () => {}
    vi.spyOn(i18n, 'loadMessages').mockImplementation((code) =>
      code === 'en'
        ? Promise.resolve(messagesFor('en'))
        : new Promise((resolve) => (arrive = () => resolve(messagesFor(code)))),
    )
    const { user } = await renderRoute('/settings')
    const language = screen.getByRole('combobox', { name: 'Language' })
    await user.click(language)
    await user.click(screen.getByRole('option', { name: 'Português (Brasil)' }))
    expect(language).toHaveTextContent('Português (Brasil)')
    await user.click(language)
    await user.click(screen.getByRole('option', { name: 'English' }))
    await waitFor(() => expect(language).toHaveTextContent('English'))

    await act(async () => arrive())
    expect(useSettingsStore.getState().locale).toBe('en')
    expect(language).toHaveTextContent('English')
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

describe('the danger zone', () => {
  const phrase = () => screen.getByTestId('danger-phrase')
  const inYear = (year: number) => ({
    [`${year}-03`]: [
      makeExpense({
        id: `e-${year}` as Uuid,
        month: `${year}-03` as Month,
        date: `${year}-03-02` as IsoDate,
      }),
    ],
  })

  it.each(['en', 'pt-BR'] as const)(
    'deletes only once the phrase it shows in %s is typed',
    async (locale) => {
      const copy = messagesFor(locale).settings.danger
      const { user } = await renderRoute('/settings', { locale })
      await user.click(screen.getByTestId('danger-all'))
      const dialog = await screen.findByRole('alertdialog', { name: copy.confirm.allTitle })
      expect(dialog).toHaveTextContent(copy.confirm.allMessage)
      expect(dialog).toHaveTextContent(copy.confirm.allPhrase)

      await user.type(phrase(), copy.confirm.allPhrase.slice(0, -1))
      expect(screen.getByTestId('danger-delete')).toBeDisabled()

      // As a phone's keyboard may write it.
      await user.clear(phrase())
      await user.type(phrase(), ` ${copy.confirm.allPhrase.toUpperCase()} `)
      await user.click(screen.getByTestId('danger-delete'))
      await waitFor(() => expect(names()).toEqual([]))
      expect(downloads).toEqual([])
      expect(await screen.findByText(copy.deleted)).toBeInTheDocument()
    },
  )

  it('deletes all entries and keeps categories, cards and goals', async () => {
    const card = {
      id: 'card-1' as CardId,
      name: 'Card',
      color: 'oklch(0.62 0.10 250)',
      limit: null,
      order: 0,
    } as CreditCard
    const goal = makeGoal()
    useCatalogStore.setState({ creditCards: [card] })
    usePlanningStore.setState({ goals: [goal], installments: [makeInstallment()] })
    useLedgerStore.setState({
      incomes: { [AUGUST]: [makeIncome()] },
      savingsEntries: { [AUGUST]: [makeSavingsEntry()] },
      recurrences: [makeRecurrence()],
    })
    await indexedDbAdapter.writeBackup(LEDGER_STORAGE_KEY, { old: true }, 1)

    expect(await deleteEntries('all')).toBe(true)
    const { incomes, expenses, savingsEntries, recurrences, cardBills, horizon } =
      useLedgerStore.getState()
    expect({ incomes, expenses, savingsEntries, recurrences, cardBills, horizon }).toEqual({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: '2026-12',
    })
    expect(await indexedDbAdapter.listBackups(LEDGER_STORAGE_KEY)).toEqual([])
    expect(usePlanningStore.getState()).toMatchObject({ goals: [goal], installments: [] })
    expect(useCatalogStore.getState()).toMatchObject({
      creditCards: [card],
      categories: DEFAULT_CATEGORIES,
    })
  })

  it('exports without deleting, then deletes the chosen year alone', async () => {
    useLedgerStore.setState({ expenses: { ...inYear(2025), ...inYear(2026) } })
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByRole('combobox', { name: 'Delete a year' }))
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '2026',
      '2025',
    ])
    await user.click(screen.getByRole('option', { name: '2025' }))
    await screen.findByRole('alertdialog', { name: 'Delete the entries of 2025?' })

    await user.type(phrase(), 'delete 2026')
    expect(screen.getByTestId('danger-delete')).toBeDisabled()
    await user.clear(phrase())
    await user.type(phrase(), 'delete 2025')
    await user.click(screen.getByTestId('danger-export'))
    expect(phrase()).toHaveAccessibleDescription('Check that the file was saved before you delete.')
    expect(downloads).toHaveLength(1)
    expect(await downloads[0]!.blob.text()).toContain('e-2025')
    expect(Object.keys(useLedgerStore.getState().expenses)).toHaveLength(2)
    await user.click(screen.getByTestId('danger-delete'))

    await waitFor(() =>
      expect(Object.keys(useLedgerStore.getState().expenses)).toEqual(['2026-03']),
    )
  })

  it('says which installment plans stay in the year', async () => {
    usePlanningStore.setState({
      installments: [makeInstallment({ startMonth: '2026-11' as Month, totalInstallments: 4 })],
    })
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByTestId('danger-year'))
    await user.click(screen.getByRole('option', { name: '2026' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('installment plans that fall entirely in it')
    expect(dialog).toHaveTextContent(
      '1 installment plan also has months in another year, so it stays whole, 2026 included.',
    )
  })

  it('asks for the phrase again when the export would not import again', async () => {
    useLedgerStore.setState({
      expenses: { [AUGUST]: [makeExpense({ name: 'Orphan', categoryId: 'gone' as CategoryId })] },
    })
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByTestId('danger-all'))
    await user.type(phrase(), 'delete everything')
    await user.click(screen.getByTestId('danger-export'))

    expect(within(screen.getByRole('alertdialog')).getByRole('alert')).toHaveTextContent(
      'Nagi may not be able to import the exported file.',
    )
    expect(phrase()).toHaveValue('')
    expect(screen.getByTestId('danger-delete')).toBeDisabled()
    expect(names()).toEqual(['Orphan'])
    expect(useToastStore.getState().toasts).toEqual([])

    // The next opening starts clean.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByTestId('danger-all'))
    expect(phrase()).toBeValid()
    expect(phrase()).not.toHaveAccessibleDescription()

    await user.type(phrase(), 'delete everything')
    await user.click(screen.getByTestId('danger-delete'))
    await waitFor(() => expect(names()).toEqual([]))
  })

  it.each(['all', 2026] as const)('deletes the migration copies with %s', async (scope) => {
    const keys = [LEDGER_STORAGE_KEY, PLANNING_STORAGE_KEY]
    for (const key of keys) await indexedDbAdapter.writeBackup(key, { old: true }, 1)
    expect(await deleteEntries(scope)).toBe(true)
    for (const key of keys) expect(await indexedDbAdapter.listBackups(key)).toEqual([])
  })

  it('keeps the migration copies when the deletion could not be stored', async () => {
    await indexedDbAdapter.writeBackup(LEDGER_STORAGE_KEY, { old: true }, 1)
    vi.spyOn(indexedDbAdapter, 'setItems').mockRejectedValue(new Error('quota'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await deleteEntries('all')).toBe(false)
    expect(await indexedDbAdapter.listBackups(LEDGER_STORAGE_KEY)).toHaveLength(1)
    await indexedDbAdapter.pruneBackups(LEDGER_STORAGE_KEY, 0)
  })

  it('still counts as deleted when only the migration copies could not go', async () => {
    vi.spyOn(indexedDbAdapter, 'pruneBackups').mockRejectedValue(new Error('blocked'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await deleteEntries('all')).toBe(true)
    expect(names()).toEqual([])
  })

  it('asks for the phrase again after Cancel', async () => {
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByTestId('danger-all'))
    await user.type(phrase(), 'delete everything')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(names()).toEqual(['On this device'])
    await waitFor(() => expect(screen.getByTestId('danger-all')).toHaveFocus())

    await user.click(screen.getByTestId('danger-all'))
    expect(phrase()).toHaveValue('')
  })

  it('says so, and deletes nothing, when the device cannot store it', async () => {
    vi.spyOn(indexedDbAdapter, 'setItems').mockRejectedValue(new Error('quota'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { user } = await renderRoute('/settings')
    await user.click(screen.getByTestId('danger-all'))
    await user.type(phrase(), 'delete everything')
    await user.click(screen.getByTestId('danger-delete'))
    expect(await screen.findByText('Nothing was deleted')).toBeInTheDocument()
    expect(names()).toEqual(['On this device'])
  })

  it('offers no year when only a plan that would stay is left', async () => {
    useLedgerStore.setState({ expenses: {} })
    usePlanningStore.setState({
      installments: [makeInstallment({ startMonth: '2026-11' as Month, totalInstallments: 4 })],
    })
    await renderRoute('/settings')
    expect(screen.getByTestId('danger-year')).toBeDisabled()
    expect(screen.getByText('No year has anything to delete on its own.')).toBeInTheDocument()
    expect(screen.getByTestId('danger-all')).toBeEnabled()
  })

  it('has nothing to press with nothing recorded', async () => {
    useLedgerStore.setState({ expenses: {} })
    await renderRoute('/settings')
    expect(screen.getByTestId('danger-year')).toBeDisabled()
    expect(screen.getByTestId('danger-all')).toBeDisabled()
    expect(screen.getAllByText('Nothing recorded yet.')).toHaveLength(2)
  })
})
