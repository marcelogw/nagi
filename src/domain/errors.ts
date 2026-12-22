/**
 * Thrown when an id names nothing that exists: a deleted record, or one a form
 * was about to point at. Each kind of record has its own subclass; this is what
 * they share, for a caller to whom only "it is gone" matters.
 */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NotFoundError'
  }
}
