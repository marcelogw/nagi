import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { IntlProvider } from 'use-intl'
import type { RegisterSWOptions } from 'vite-plugin-pwa/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/messages/en.json'
import { useToastStore } from '@/stores/toast-store'
import { useAppUpdate } from './use-app-update'

const HOUR_MS = 60 * 60 * 1000

const { registerSW, reload } = vi.hoisted(() => ({ registerSW: vi.fn(), reload: vi.fn() }))
vi.mock('virtual:pwa-register', () => ({ registerSW }))

function wrapper({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale="en" messages={en}>
      {children}
    </IntlProvider>
  )
}

/** Mounts the hook and returns what it asked the service worker to call back. */
function mount() {
  renderHook(() => useAppUpdate(), { wrapper })
  return registerSW.mock.calls[0]![0] as RegisterSWOptions
}

const comeBack = () => document.dispatchEvent(new Event('visibilitychange'))

beforeEach(() => {
  vi.useFakeTimers()
  registerSW.mockReset().mockReturnValue(reload)
  reload.mockReset().mockResolvedValue(undefined)
  useToastStore.setState({ toasts: [] })
})

afterEach(() => vi.useRealTimers())

describe('useAppUpdate', () => {
  it('says nothing until a new version is ready, then offers to reload', () => {
    const options = mount()
    expect(useToastStore.getState().toasts).toEqual([])

    act(() => options.onNeedRefresh?.())

    const [toast] = useToastStore.getState().toasts
    expect(toast?.message).toBe(en.appUpdate.ready)
    expect(reload).not.toHaveBeenCalled()

    toast?.action?.run()
    expect(reload).toHaveBeenCalledOnce()
  })

  it('looks for a new version on coming back, at most once an hour', () => {
    const update = vi.fn().mockRejectedValue(new Error('offline'))
    mount().onRegisteredSW?.('/sw.js', { update } as unknown as ServiceWorkerRegistration)

    comeBack()
    expect(update).not.toHaveBeenCalled()

    vi.advanceTimersByTime(HOUR_MS)
    comeBack()
    comeBack()
    expect(update).toHaveBeenCalledOnce()
  })
})
