import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import type { Timestamp } from '@/domain/date'
import type { Month } from '@/domain/month'
import { makeExpense } from '@/domain/testing/fixtures'
import { toJson } from '@/persistence/export'
import { currentSnapshot } from '@/stores/backup'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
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
    expect(names()).toEqual(['From the file'])
  })

  it('replaces without a file, and Undo puts everything back', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, backupOf('From the file'))
    await user.click(await screen.findByTestId('import-only'))
    expect(downloads).toEqual([])
    expect(names()).toEqual(['From the file'])

    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(names()).toEqual(['On this device'])
  })

  it('has nothing to export first on an empty device', async () => {
    const file = backupOf('From the file')
    useLedgerStore.setState({ expenses: {} })
    const { user } = await renderRoute('/settings')
    await choose(user, file)

    expect(await screen.findByRole('alertdialog', { name: 'Import this backup?' })).toBeVisible()
    expect(screen.queryByTestId('import-export-first')).toBeNull()
    await user.click(screen.getByTestId('import-only'))
    expect(names()).toEqual(['From the file'])
  })

  it('refuses a file it cannot read, says why, and takes the message back on a good one', async () => {
    const { user } = await renderRoute('/settings')
    await choose(user, new File(['{}'], 'other.json', { type: 'application/json' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This file is not a Nagi backup. Nothing on this device was changed.',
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
