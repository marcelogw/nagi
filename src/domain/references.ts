import { CategoryNotFoundError } from './categories'
import { CardNotFoundError } from './creditCards'
import type {
  CardBill,
  CardId,
  Category,
  CategoryId,
  CategoryType,
  CreditCard,
  Expense,
  Goal,
  Income,
  Installment,
  Recurrence,
  SavingsEntry,
} from './entities'
import { GoalNotFoundError } from './goals'
import type { Uuid } from './ids'
import type { Month } from './month'

/**
 * The categories, cards and goals that stored records name by id, checked
 * before a write. A form or an undo can hold an id that was deleted after it
 * was read — in another tab, or in this one — and a stored id that resolves to
 * nothing makes the exported backup one the import refuses (invariants 3, 6
 * and 9). Pure: the stores supply what exists.
 */
export type Reference =
  | { to: 'category'; id: CategoryId; type: CategoryType }
  | { to: 'card'; id: CardId }
  | { to: 'goal'; id: Uuid }

/** What a reference can resolve to. */
export type ReferenceTargets = {
  categories: readonly Category[]
  creditCards: readonly CreditCard[]
  goals: readonly Goal[]
}

/** The fields of a record, a template, an override or a change that name something. */
type Referring = { categoryId?: CategoryId; cardId?: CardId | null; goalId?: Uuid }

/** What `fields` names. `type` is the category type a record of its kind takes. */
export function referencesOf(fields: Referring, type: CategoryType): Reference[] {
  const { categoryId, cardId, goalId } = fields
  return [
    ...(categoryId === undefined ? [] : [{ to: 'category' as const, id: categoryId, type }]),
    // `null` is an override clearing the card for its month.
    ...(cardId == null ? [] : [{ to: 'card' as const, id: cardId }]),
    ...(goalId === undefined ? [] : [{ to: 'goal' as const, id: goalId }]),
  ]
}

type LedgerRecords = {
  incomes: Record<Month, Income[]>
  expenses: Record<Month, Expense[]>
  savingsEntries: Record<Month, SavingsEntry[]>
  cardBills: Record<Month, CardBill[]>
  recurrences: readonly Recurrence[]
}

/** Everything the ledger names: its entries, its rules' templates and their overrides. */
export function ledgerReferences(ledger: LedgerRecords): Reference[] {
  const entries = (byMonth: Record<Month, Referring[]>, type: CategoryType) =>
    Object.values(byMonth).flatMap((rows) => rows.flatMap((row) => referencesOf(row, type)))
  return [
    ...entries(ledger.incomes, 'income'),
    ...entries(ledger.expenses, 'expense'),
    ...entries(ledger.savingsEntries, 'savings'),
    ...entries(ledger.cardBills, 'expense'),
    ...ledger.recurrences.flatMap(({ kind, template, exceptions }) => [
      ...referencesOf(template, kind),
      ...Object.values(exceptions).flatMap((exception) =>
        'override' in exception ? referencesOf(exception.override, kind) : [],
      ),
    ]),
  ]
}

/** Everything the installment plans name. */
export function installmentReferences(installments: readonly Installment[]): Reference[] {
  return installments.flatMap((installment) => referencesOf(installment, 'expense'))
}

const keyOf = (reference: Reference) =>
  reference.to === 'category'
    ? `category/${reference.type}/${reference.id}`
    : `${reference.to}/${reference.id}`

/** The references in `next` that `current` does not hold — what a write adds. */
export function addedReferences(
  current: readonly Reference[],
  next: readonly Reference[],
): Reference[] {
  const held = new Set(current.map(keyOf))
  return next.filter((reference) => !held.has(keyOf(reference)))
}

/**
 * Throws the not-found error of the first reference that resolves to nothing.
 * A category of another type counts as not found: no category of the record's
 * type has that id.
 */
export function assertReferencesResolve(
  references: readonly Reference[],
  { categories, creditCards, goals }: ReferenceTargets,
): void {
  for (const reference of references) {
    switch (reference.to) {
      case 'category': {
        const { id, type } = reference
        if (!categories.some((c) => c.id === id && c.type === type)) {
          throw new CategoryNotFoundError(id)
        }
        break
      }
      case 'card':
        if (!creditCards.some((card) => card.id === reference.id)) {
          throw new CardNotFoundError(reference.id)
        }
        break
      case 'goal':
        if (!goals.some((goal) => goal.id === reference.id)) {
          throw new GoalNotFoundError(reference.id)
        }
    }
  }
}
