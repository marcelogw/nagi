import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { IntlProvider } from 'use-intl'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/i18n/messages/en.json'
import { useAppUpdateStore } from '@/stores/app-update-store'
import { useToastStore } from '@/stores/toast-store'
import { useAppUpdate } from './use-app-update'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale="en" messages={en}>
      {children}
    </IntlProvider>
  )
}

const offer = () => act(() => useAppUpdateStore.setState((s) => ({ offers: s.offers + 1 })))
const toasts = () => useToastStore.getState().toasts

beforeEach(() => {
  useToastStore.setState({ toasts: [] })
  useAppUpdateStore.setState({ offers: 0, apply: () => {} })
})

describe('useAppUpdate', () => {
  it('says nothing until a new version is ready, then offers to reload', () => {
    const apply = vi.fn()
    useAppUpdateStore.setState({ apply })
    renderHook(() => useAppUpdate(), { wrapper })
    expect(toasts()).toEqual([])

    offer()

    expect(toasts()[0]?.message).toBe(en.appUpdate.ready)
    expect(apply).not.toHaveBeenCalled()
    toasts()[0]?.action?.run()
    expect(apply).toHaveBeenCalledOnce()
  })

  it('keeps one toast however often it is offered', () => {
    renderHook(() => useAppUpdate(), { wrapper })
    offer()
    offer()
    expect(toasts()).toHaveLength(1)
  })
})
