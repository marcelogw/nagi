import { set } from 'idb-keyval'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentMonth } from '@/domain/month'
import type { IsoDate } from '@/domain/date'
import type { CategoryId } from '@/domain/entities'
import type { Cents } from '@/domain/money'
import { indexedDbAdapter } from '@/persistence/db'
import { LEDGER_STORAGE_KEY, LEDGER_STORE_VERSION, useLedgerStore } from './ledger-store'
import { SETTINGS_STORAGE_KEY, useSettingsStore } from './settings-store'
import { syncWithOtherTabs } from './tab-sync'

// Another tab is another channel of the same name; the adapter's own channel is this tab's.
const otherTab = new BroadcastChannel('nagi-storage')
const reload = vi.fn()
let stop: () => void

const income = (name: string) => ({
  month: currentMonth(),
  date: `${currentMonth()}-05` as IsoDate,
  name,
  amount: 1000 as Cents,
  categoryId: 'other-income' as CategoryId,
})

const names = () =>
  Object.values(useLedgerStore.getState().incomes).flatMap((entries) => entries.map((e) => e.name))

/** What another tab does: write the whole store, then say so. */
async function writeElsewhere(name: string, version = LEDGER_STORE_VERSION) {
  const entry = { ...income(name), id: name, createdAt: 'x', updatedAt: 'x' }
  const state = {
    incomes: { [currentMonth()]: [entry] },
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    horizon: useLedgerStore.getState().horizon,
  }
  await set(LEDGER_STORAGE_KEY, JSON.stringify({ state, version }))
  otherTab.postMessage([LEDGER_STORAGE_KEY])
}

describe('tab-sync', () => {
  beforeEach(() => {
    reload.mockClear()
    useLedgerStore.setState({ incomes: {} })
    stop = syncWithOtherTabs(reload)
  })
  afterEach(() => stop())

  it('lands the next edit on top of what another tab wrote', async () => {
    useLedgerStore.getState().createEntry('income', income('Here before'))
    await writeElsewhere('Imported elsewhere')
    await vi.waitFor(() => expect(names()).toEqual(['Imported elsewhere']))

    useLedgerStore.getState().createEntry('income', income('Added here'))
    await vi.waitFor(async () => {
      const stored = await indexedDbAdapter.getItem(LEDGER_STORAGE_KEY)
      expect(stored).toContain('Imported elsewhere')
      expect(stored).toContain('Added here')
    })
    expect(reload).not.toHaveBeenCalled()
  })

  it('says what it wrote once it is stored, and says nothing after only reading', async () => {
    const heard = vi.fn()
    otherTab.addEventListener('message', (event) => heard(event.data))
    await indexedDbAdapter.setItems([
      ['a', '1'],
      ['b', '2'],
    ])
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(['a', 'b']))

    useLedgerStore.getState().createEntry('income', income('Here'))
    // Two writes: the reset before each test, and this one.
    await vi.waitFor(() =>
      expect(heard.mock.calls.flat(2)).toEqual(['nagi-ledger', 'a', 'b', 'nagi-ledger']),
    )

    heard.mockClear()
    await writeElsewhere('Elsewhere')
    await vi.waitFor(() => expect(names()).toEqual(['Elsewhere']))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(heard).not.toHaveBeenCalled()
  })

  it('reloads when the other tab runs a newer version, leaving its data alone', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await writeElsewhere('From the future', LEDGER_STORE_VERSION + 1)
    await vi.waitFor(() => expect(reload).toHaveBeenCalled())
    const stored = await indexedDbAdapter.getItem(LEDGER_STORAGE_KEY)
    expect(JSON.parse(stored ?? '{}').version).toBe(LEDGER_STORE_VERSION + 1)
  })

  it('takes a setting changed in another tab', () => {
    const { state, version } = JSON.parse(
      localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{"state":{},"version":0}',
    )
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ state: { ...state, theme: 'dark' }, version }),
    )
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_STORAGE_KEY }))
    expect(useSettingsStore.getState().theme).toBe('dark')
    useSettingsStore.getState().setTheme('system')
  })
})
