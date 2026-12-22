/** How long the file's object URL outlives the click. Safari reads it after the click returns. */
const REVOKE_DELAY_MS = 60_000

/** Hands the browser a text file to save, under `name`. */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
