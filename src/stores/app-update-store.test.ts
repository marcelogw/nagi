import type { RegisterSWOptions } from 'vite-plugin-pwa/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UPDATE_CHECK_INTERVAL_MS, useAppUpdateStore, watchForAppUpdate } from './app-update-store'

const { registerSW } = vi.hoisted(() => ({ registerSW: vi.fn() }))
vi.mock('virtual:pwa-register', () => ({ registerSW }))

const reload = vi.fn()
let worker: EventTarget & { controller: object | null }
let stop: () => void

/** Starts watching, and hands over a registration as the plugin does. */
function start(registration: object = {}) {
  stop = watchForAppUpdate(reload)
  const options = registerSW.mock.calls[0]![0] as RegisterSWOptions
  options.onRegisteredSW?.('/sw.js', registration as ServiceWorkerRegistration)
  return options
}

const comeBack = () => document.dispatchEvent(new Event('visibilitychange'))
const takeOver = () => worker.dispatchEvent(new Event('controllerchange'))
const offers = () => useAppUpdateStore.getState().offers

beforeEach(() => {
  vi.useFakeTimers()
  reload.mockReset()
  registerSW.mockReset().mockReturnValue(vi.fn())
  useAppUpdateStore.setState({ offers: 0 })
  worker = Object.assign(new EventTarget(), { controller: null })
  vi.stubGlobal('navigator', { serviceWorker: worker })
})

afterEach(() => {
  stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('watchForAppUpdate', () => {
  it('reloads for a new version, not for the first worker of the first visit', () => {
    start()
    takeOver()
    expect(reload).not.toHaveBeenCalled()
    takeOver()
    expect(reload).toHaveBeenCalledOnce()
  })

  describe('in a page opened by a hard reload', () => {
    const hardReloaded = { active: { state: 'activated' } }

    it('offers a version that took over by itself, and reloads once accepted', () => {
      start(hardReloaded)
      takeOver()
      expect(reload).not.toHaveBeenCalled()
      expect(offers()).toBe(1)

      vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
      comeBack()
      expect(offers()).toBe(2)

      useAppUpdateStore.getState().apply()
      expect(reload).toHaveBeenCalledOnce()
    })

    it('accepts a newer version waiting behind the one that took over', () => {
      const update = vi.fn()
      registerSW.mockReturnValue(update)
      start({ ...hardReloaded, waiting: {} })
      takeOver()
      useAppUpdateStore.getState().apply()
      expect(update).toHaveBeenCalledOnce()
      expect(reload).not.toHaveBeenCalled()
      takeOver()
      expect(reload).toHaveBeenCalledOnce()
    })

    it('reloads when the version it accepted takes over', () => {
      start(hardReloaded)
      useAppUpdateStore.getState().apply()
      expect(reload).not.toHaveBeenCalled()
      takeOver()
      expect(reload).toHaveBeenCalledOnce()
    })
  })

  it('says nothing when the first worker claims a second tab of the first visit', () => {
    start({ active: { state: 'activating' } })
    takeOver()
    expect(reload).not.toHaveBeenCalled()
    expect(offers()).toBe(0)
  })

  it('looks for a new version on coming back, at most once an hour', () => {
    const update = vi.fn().mockResolvedValue(undefined)
    start({ update })

    comeBack()
    expect(update).not.toHaveBeenCalled()

    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    comeBack()
    comeBack()
    expect(update).toHaveBeenCalledOnce()
  })

  it('does not count a check that failed', async () => {
    const update = vi.fn().mockRejectedValue(new Error('offline'))
    start({ update })
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    comeBack()
    await vi.advanceTimersByTimeAsync(0)
    comeBack()
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('offers a version that is still waiting again', () => {
    start({ waiting: {} }).onNeedRefresh?.()
    expect(offers()).toBe(1)
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    comeBack()
    expect(offers()).toBe(2)
  })
})
