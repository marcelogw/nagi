import { afterEach, describe, expect, it, vi } from 'vitest'
import { messagesFor } from '@/test/messages'
import { LOCALES, detectLocale, loadedMessages, loadMessages } from './locales'

describe('detectLocale', () => {
  it('takes an exact tag', () => {
    expect(detectLocale(['pt-BR'])).toBe('pt-BR')
  })

  it('takes a bare language to its registered region', () => {
    expect(detectLocale(['pt'])).toBe('pt-BR')
  })

  it('takes an unregistered region to the same language', () => {
    // A browser set to European Portuguese gets Brazilian Portuguese rather than
    // English: the wrong region is a much smaller miss than the wrong language.
    expect(detectLocale(['pt-PT'])).toBe('pt-BR')
  })

  it('falls back to the source locale for an unregistered language', () => {
    expect(detectLocale(['ja', 'de-AT'])).toBe('en')
  })

  it('falls back to the source locale for an empty list', () => {
    expect(detectLocale([])).toBe('en')
  })

  it('respects the order the browser ranked the tags in', () => {
    // The user's own preference order, not the registry's: a browser asking for
    // en-GB before pt-BR wants English, even though pt-BR is the exact match.
    expect(detectLocale(['en-GB', 'pt-BR'])).toBe('en')
    expect(detectLocale(['ja', 'pt-BR', 'en'])).toBe('pt-BR')
  })
})

describe('loadMessages', () => {
  afterEach(() => vi.restoreAllMocks())

  it('tries again after a failed download, then keeps what arrived', async () => {
    const load = vi.spyOn(LOCALES[1], 'load').mockRejectedValueOnce(new TypeError('offline'))
    await expect(loadMessages('pt-BR')).rejects.toThrow('offline')
    expect(loadedMessages('pt-BR')).toBeUndefined()

    expect(await loadMessages('pt-BR')).toEqual(messagesFor('pt-BR'))
    expect(await loadMessages('pt-BR')).toBe(loadedMessages('pt-BR'))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('gives the source language for a code that is no longer registered', async () => {
    expect(await loadMessages('xx' as never)).toEqual(messagesFor('en'))
  })
})
