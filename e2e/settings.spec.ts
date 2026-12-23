/// <reference lib="dom" />
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

/**
 * /settings — card #194: the backup is a real file that leaves the browser and
 * comes back. In every language, since it is the way data survives a device.
 */

const TODAY = new Date(2026, 6, 16, 10, 0)
const NOW = '2026-01-01T00:00:00.000Z'

const LEDGER = {
  state: {
    incomes: {
      '2026-07': [
        {
          id: 'salary',
          month: '2026-07',
          date: '2026-07-05',
          name: 'Salário de julho',
          amount: 650000,
          categoryId: 'other-income',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    },
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [
      {
        id: 'rent',
        kind: 'expense',
        startMonth: '2026-01',
        endMonth: null,
        template: { name: 'Rent', day: 5, amount: 220000, categoryId: 'other-expense' },
        exceptions: { '2026-03': { skip: true } },
      },
    ],
    horizon: '2027-06',
  },
  version: 4,
}

/** Runs one request against the store the app persists to. */
async function storage(page: Page, action: 'write' | 'read' | 'clear', value?: string) {
  return page.evaluate(
    ([kind, stored]) =>
      new Promise<string | undefined>((resolve, reject) => {
        const open = indexedDB.open('keyval-store')
        open.onupgradeneeded = () => open.result.createObjectStore('keyval')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readwrite')
          const store = tx.objectStore('keyval')
          const request =
            kind === 'write'
              ? store.put(stored, 'nagi-ledger')
              : kind === 'clear'
                ? store.clear()
                : store.get('nagi-ledger')
          tx.oncomplete = () => {
            open.result.close()
            resolve(kind === 'read' ? (request.result as string) : undefined)
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    [action, value] as const,
  )
}

const ledgerIn = async (page: Page) =>
  (JSON.parse((await storage(page, 'read')) ?? '{"state":null}') as typeof LEDGER).state

/** Reads the phrase off the field's label, as a person would, and types it. */
async function typePhraseShown(page: Page) {
  const dialog = page.getByTestId('danger-confirm')
  await expect(page.getByTestId('danger-delete')).toBeDisabled()
  const label = await dialog.locator('label').textContent()
  const phrase = /“(.+)”/.exec(label ?? '')?.[1]
  await page.getByTestId('danger-phrase').fill(phrase ?? '')
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY)
})

for (const locale of ['en-US', 'pt-BR']) {
  test.describe(locale, () => {
    test.use({ locale })

    test('a backup leaves the device as a file and brings everything back', async ({ page }) => {
      await page.goto('/settings')
      await storage(page, 'write', JSON.stringify(LEDGER))
      await page.reload()

      const downloading = page.waitForEvent('download')
      await page.getByTestId('backup-export').click()
      const download = await downloading
      expect(download.suggestedFilename()).toBe('nagi-2026-07-16.json')
      const file = await download.path()
      expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject(LEDGER.state)

      // A new device: nothing stored, so nothing to export first.
      await storage(page, 'clear')
      await page.reload()
      await page.getByTestId('backup-file').setInputFiles(file)
      await expect(page.getByTestId('import-confirm')).toBeVisible()
      await expect(page.getByTestId('import-export-first')).toHaveCount(0)
      await page.getByTestId('import-only').click()
      await expect(page.getByTestId('import-confirm')).toHaveCount(0)

      await expect.poll(() => ledgerIn(page)).toEqual(LEDGER.state)
      await page.goto('/months/2026-07')
      await expect(page.getByText('Salário de julho')).toBeVisible()
    })

    test('the phrase on screen is the one that deletes', async ({ page, context }) => {
      await page.goto('/settings')
      await storage(page, 'write', JSON.stringify(LEDGER))
      await page.reload()
      const other = await context.newPage()
      await other.clock.setFixedTime(TODAY)
      await other.goto('/months/2026-07')
      await expect(other.getByText('Salário de julho')).toBeVisible()

      // A year first: the rule goes on in the next one.
      await page.getByTestId('danger-year').press('Enter')
      await page.getByRole('option', { name: '2026' }).press('Enter')
      await typePhraseShown(page)
      const downloading = page.waitForEvent('download')
      await page.getByTestId('danger-export').click()
      const saved = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
      expect(saved).toMatchObject(LEDGER.state)
      expect(await ledgerIn(page)).toEqual(LEDGER.state)
      await page.getByTestId('danger-delete').click()
      await expect
        .poll(async () => (await ledgerIn(page))?.recurrences.map((rule) => rule.startMonth))
        .toEqual(['2027-01'])
      expect((await ledgerIn(page)).incomes).toEqual({})
      await expect(page.getByTestId('danger-year')).toBeFocused()
      // The other tab shows it without a reload.
      await expect(other.getByText('Salário de julho')).toHaveCount(0)

      await page.getByTestId('danger-all').press('Enter')
      await typePhraseShown(page)
      await page.getByTestId('danger-delete').press('Enter')
      await expect.poll(async () => (await ledgerIn(page))?.recurrences).toEqual([])
      await expect(page.getByTestId('danger-all')).toBeDisabled()
      await expect(page.getByTestId('danger-confirm')).toHaveCount(0)
      // Its row is disabled now, so the group holds the focus.
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('SECTION')
      await page.reload()
      await expect(page.getByTestId('danger-all')).toBeDisabled()
    })
  })
}

test('on a small phone the question scrolls and its answers stay on screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/settings')
  await storage(page, 'write', JSON.stringify(LEDGER))
  await page.reload()
  await page.getByTestId('danger-year').press('Enter')
  await page.getByRole('option', { name: '2026' }).press('Enter')
  await page.getByTestId('danger-export').click()

  const dialog = page.getByTestId('danger-confirm')
  const cut = page.getByTestId('confirm-scroll')
  expect(await cut.evaluate((box) => box.scrollHeight > box.clientHeight)).toBe(true)
  for (const scrolled of [0, 9999]) {
    await cut.evaluate((box, top) => box.scrollTo(0, top), scrolled)
    for (const control of [
      dialog.getByRole('button', { name: 'Cancel' }),
      page.getByTestId('danger-export'),
      page.getByTestId('danger-delete'),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 })
    }
  }
  await expect(page.getByTestId('danger-phrase')).toBeInViewport({ ratio: 1 })
})

test('replacing data offers to save it first, and the keyboard is never lost', async ({ page }) => {
  await page.goto('/settings')
  await storage(page, 'write', JSON.stringify(LEDGER))
  await page.reload()
  const other = {
    version: 4,
    exportedAt: NOW,
    categories: ['income', 'expense', 'savings'].map((type, order) => ({
      id: `other-${type}`,
      type,
      color: 'brand-ink',
      icon: null,
      isSystem: true,
      order,
    })),
    creditCards: [],
    ...LEDGER.state,
    incomes: {},
    installments: [],
    goals: [],
  }
  const choose = async () => {
    const choosing = page.waitForEvent('filechooser')
    await page.getByTestId('backup-import').press('Enter')
    await (
      await choosing
    ).setFiles({
      name: 'other.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(other)),
    })
    await expect(page.getByTestId('import-confirm')).toBeVisible()
  }

  await choose()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('import-confirm')).toHaveCount(0)
  await expect(page.getByTestId('backup-import')).toBeFocused()

  await choose()
  const downloading = page.waitForEvent('download')
  await page.getByTestId('import-export-first').click()
  const saved = JSON.parse(await readFile(await (await downloading).path(), 'utf8'))
  expect(saved).toMatchObject(LEDGER.state)
  await expect.poll(async () => (await ledgerIn(page))?.incomes).toEqual({})
  await expect(page.getByTestId('backup-import')).toBeFocused()

  await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => ledgerIn(page)).toEqual(LEDGER.state)
})

test('an import in one tab survives an edit in another left open', async ({ page, context }) => {
  await page.goto('/settings')
  await storage(page, 'write', JSON.stringify(LEDGER))
  await page.reload()
  const downloading = page.waitForEvent('download')
  await page.getByTestId('backup-export').click()
  const file = await (await downloading).path()
  await storage(page, 'clear')

  // The other tab opens on an empty device and stays open through the import.
  const other = await context.newPage()
  await other.clock.setFixedTime(TODAY)
  await other.goto('/months/2026-07')
  await expect(other.getByTestId('monthly-view-empty')).toBeVisible()

  await page.reload()
  await page.getByTestId('backup-file').setInputFiles(file)
  await page.getByTestId('import-only').click()
  await expect.poll(() => ledgerIn(page)).toEqual(LEDGER.state)

  // Shown without a reload, and the next edit there lands on top of it.
  await expect(other.getByText('Salário de julho')).toBeVisible()
  await other.getByTestId('entry-new').click()
  const form = other.getByTestId('entry-form')
  await form.getByTestId('entry-type').getByText('Income', { exact: true }).click()
  await form.getByTestId('entry-amount').fill('100.00')
  await form.getByTestId('entry-name').fill('Refund')
  await form.getByRole('combobox', { name: 'Category' }).click()
  await other.getByRole('option').first().click()
  await form.getByTestId('entry-form-save').click()
  await expect(form).toBeHidden()

  const names = async () => (await ledgerIn(page)).incomes['2026-07'].map((entry) => entry.name)
  await expect.poll(names).toEqual(['Salário de julho', 'Refund'])
  expect((await ledgerIn(page)).recurrences).toEqual(LEDGER.state.recurrences)

  // Undo here would take the other tab's entry with it, so it declines.
  await page.getByTestId('toast').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('The import was not undone')).toBeVisible()
  expect(await names()).toEqual(['Salário de julho', 'Refund'])
})

test('language and currency change in place, apart, and stay after a reload', async ({ page }) => {
  await page.goto('/settings')
  // Gone if anything reloads the page on the way.
  await page.evaluate(() => Object.assign(window, { sameDocument: true }))

  // By keyboard: the row opens, moves and chooses like any select.
  await page.getByRole('combobox', { name: 'Language' }).press('Enter')
  await expect(page.getByRole('option', { name: 'English' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { name: 'Português (Brasil)' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Perfil', level: 2 })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  const currency = page.getByRole('combobox', { name: 'Moeda' })
  await expect(currency).toContainText('Real brasileiro — R$')
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true)

  await currency.click()
  await page.getByRole('option', { name: /Euro/ }).click()
  await expect(currency).toContainText('Euro — €')

  await page.reload()
  await expect(currency).toContainText('Euro — €')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
})

test('only the language in use is downloaded, and one that fails works after a reload', async ({
  page,
}) => {
  const catalogues: string[] = []
  page.on('request', (request) => {
    const name = /messages\/(.+)\.json/.exec(request.url())?.[1]
    if (name) catalogues.push(name)
  })
  await page.route(/messages\/pt-BR\.json/, (route) => route.abort())
  await page.goto('/settings')
  const language = page.getByRole('combobox', { name: 'Language' })
  await expect(language).toContainText('English')
  expect(new Set(catalogues)).toEqual(new Set(['en']))

  await language.click()
  await page.getByRole('option', { name: 'Português (Brasil)' }).click()
  await expect(page.getByText("Couldn't change the language")).toBeVisible()
  await expect(language).toContainText('English')

  await page.unroute(/messages\/pt-BR\.json/)
  await page.reload()
  await language.click()
  await page.getByRole('option', { name: 'Português (Brasil)' }).click()
  await expect(page.getByRole('heading', { name: 'Perfil', level: 2 })).toBeVisible()
})

test('a language chosen in one tab reaches the other', async ({ page, context }) => {
  await page.goto('/settings')
  const other = await context.newPage()
  await other.goto('/goals')
  await expect(other.locator('html')).toHaveAttribute('lang', 'en')

  await page.getByRole('combobox', { name: 'Language' }).click()
  await page.getByRole('option', { name: 'Português (Brasil)' }).click()
  await expect(other.getByRole('heading', { name: 'Metas', level: 2 })).toBeVisible()
  await expect(other.locator('html')).toHaveAttribute('lang', 'pt-BR')
})

test('a theme chosen in one tab reaches the other', async ({ page, context }) => {
  await page.goto('/settings')
  const other = await context.newPage()
  await other.goto('/goals')
  await page.getByTestId('settings-theme').getByText('Dark', { exact: true }).click()
  await expect(other.locator('html')).toHaveClass(/dark/)
})
