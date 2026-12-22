/**
 * The fields of `next` that differ from `original` — what an edit form changed.
 * A form sends only these: a field nobody touched may have been changed in
 * another tab since the form opened, and sending it back would undo that.
 */
export function changedFields<T extends object>(original: T, next: T): Partial<T> {
  const keys = Object.keys(next) as (keyof T)[]
  return Object.fromEntries(
    keys.filter((key) => next[key] !== original[key]).map((key) => [key, next[key]]),
  ) as Partial<T>
}
