/**
 * Tells the other open tabs that something was written, and hears it from them.
 *
 * Each tab keeps its own copy of the stores and writes a whole store at a time,
 * so a tab that missed a write would put its older copy back over it.
 * `src/stores/tab-sync.ts` is what listens and reads again.
 */

const CHANNEL_NAME = 'nagi-storage'

// One channel for both directions: a channel never hears its own messages,
// which is what keeps a tab from reading back what it has just written.
const channel = new BroadcastChannel(CHANNEL_NAME)

/** Call once the write is stored, never before: the others read as soon as they hear. */
export function announceWrite(keys: string[]): void {
  channel.postMessage(keys)
}

/** Runs `listener` with the keys another tab wrote. Returns the way to stop. */
export function onWriteElsewhere(listener: (keys: string[]) => void): () => void {
  const handle = (event: MessageEvent<string[]>) => listener(event.data)
  channel.addEventListener('message', handle)
  return () => channel.removeEventListener('message', handle)
}
