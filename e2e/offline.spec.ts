import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'

/**
 * The installed app: what the service worker does, against the built app — the
 * dev server has none.
 */

/** Every route, by path and the screen it draws. */
const ROUTES = [
  ['/dashboard', 'dashboard-screen'],
  ['/months/2026-07', 'monthly-view'],
  ['/goals', 'goals-screen'],
  ['/cards', 'cards-screen'],
  ['/categories', 'categories-screen'],
  ['/settings', 'settings-screen'],
] as const

/** The first visit, up to the moment the worker holds the whole app. */
async function firstVisit(page: Page, url = '/') {
  await page.goto(url)
  await expect(page.getByTestId('app-shell')).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
}

/**
 * The built app behind an address of its own, where a release can happen: the
 * worker's file changes, which is all a browser looks at. Playwright cannot
 * rewrite that request itself — it does not route a worker's own script.
 */
async function serveReleases(builtURL: string) {
  let released = false
  const server = createServer(async (request, response) => {
    const answer = await fetch(new URL(request.url ?? '/', builtURL))
    let body = Buffer.from(await answer.arrayBuffer())
    if (released && request.url === '/sw.js') body = Buffer.concat([body, Buffer.from('\n// next')])
    response.writeHead(answer.status, {
      'content-type': answer.headers.get('content-type') ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    })
    response.end(body)
  })
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready))
  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}/`,
    release: () => {
      released = true
    },
    close: () => server.close(),
  }
}

test('one visit is enough: every screen opens offline, seen before or not', async ({
  page,
  context,
}) => {
  await firstVisit(page)
  await context.setOffline(true)

  for (const [path, screen] of ROUTES) {
    await page.goto(path)
    await expect(page.getByTestId(screen), path).toBeVisible()
  }
})

test('the other language opens offline too', async ({ page, context }) => {
  await firstVisit(page)
  await context.setOffline(true)

  await page.evaluate(() => {
    const stored = JSON.parse(localStorage.getItem('nagi-settings') ?? '{"state":{},"version":0}')
    stored.state.locale = 'pt-BR'
    localStorage.setItem('nagi-settings', JSON.stringify(stored))
  })
  await page.goto('/settings')
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR')
  await expect(page.getByTestId('settings-screen')).toBeVisible()
})

test('what a browser asks for before it offers to install is there', async ({ page, request }) => {
  await page.goto('/')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await request.get(href!)).json()

  expect(manifest).toMatchObject({ name: 'Nagi', start_url: '/', display: 'standalone' })
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src)
    expect(response.headers()['content-type'], icon.src).toBe('image/png')
  }
})

test('a new version waits for its toast, and reloading brings it in', async ({ page, baseURL }) => {
  const app = await serveReleases(baseURL!)
  try {
    await firstVisit(page, app.url)
    const toast = page.getByTestId('toast')
    const waiting = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration()
        return registration?.waiting != null
      })

    app.release()
    await page.reload()
    await expect(toast).toBeVisible()
    expect(await waiting()).toBe(true)

    // Left alone, it is offered again: the version is still waiting.
    await page.reload()
    await expect(toast).toBeVisible()

    const reloaded = page.waitForEvent('load')
    await toast.getByRole('button').first().click()
    await reloaded

    await expect(page.getByTestId('dashboard-screen')).toBeVisible()
    expect(await waiting()).toBe(false)
    await expect(toast).toBeHidden()
  } finally {
    app.close()
  }
})

test('the tab of the first visit takes a new version too', async ({ page, baseURL }) => {
  const app = await serveReleases(baseURL!)
  try {
    await firstVisit(page, app.url)
    app.release()
    // What coming back to an app left open does, without waiting the hour.
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update()
    })

    const toast = page.getByTestId('toast')
    await expect(toast).toBeVisible()
    const reloaded = page.waitForEvent('load')
    await toast.getByRole('button').first().click()
    await reloaded
    await expect(page.getByTestId('dashboard-screen')).toBeVisible()
  } finally {
    app.close()
  }
})

test('a tab opened by a hard reload is asked before it reloads', async ({ page, baseURL }) => {
  const app = await serveReleases(baseURL!)
  try {
    await firstVisit(page, app.url)
    const devtools = await page.context().newCDPSession(page)
    const hardReloaded = page.waitForEvent('load')
    await devtools.send('Page.reload', { ignoreCache: true })
    await hardReloaded
    await expect(page.getByTestId('dashboard-screen')).toBeVisible()
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()

    let loads = 0
    page.on('load', () => loads++)
    app.release()
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update()
    })

    const toast = page.getByTestId('toast')
    await expect(toast).toBeVisible()
    expect(loads).toBe(0)

    const reloaded = page.waitForEvent('load')
    await toast.getByRole('button').first().click()
    await reloaded
    await expect(page.getByTestId('dashboard-screen')).toBeVisible()
    await expect(toast).toBeHidden()
  } finally {
    app.close()
  }
})

test('a release reaches the data-error screen by itself', async ({ page, baseURL }) => {
  const app = await serveReleases(baseURL!)
  try {
    await firstVisit(page, app.url)
    // Data from a version this one cannot read.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('keyval-store')
          request.onerror = () => reject(request.error)
          request.onsuccess = () => {
            const tx = request.result.transaction('keyval', 'readwrite')
            tx.objectStore('keyval').put('{"state":{},"version":99}', 'nagi-ledger')
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
          }
        }),
    )
    app.release()
    await page.reload()

    // The page moves to the new version, which leaves nothing waiting.
    await page.waitForEvent('load')
    await expect(page.getByTestId('app-shell')).toBeHidden()
    const waiting = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      return registration?.waiting != null
    })
    expect(waiting).toBe(false)
  } finally {
    app.close()
  }
})
