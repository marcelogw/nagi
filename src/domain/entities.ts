import type { Branded } from './brand'
import type { IsoDate, Timestamp } from './date'
import type { Uuid } from './ids'
import type { Cents } from './money'
import type { Month } from './month'

/**
 * The Phase 1 entity model — types only, no logic. Behaviour that acts on
 * these (recurrence expansion, installment scheduling, goal status) belongs
 * in the domain module that Phases 2-5 add when each feature area opens; this
 * file only owns the shape.
 *
 * `Note` is deliberately absent. `docs/decisions.md` ("Notes are out of 1.0")
 * is a decided product call and EPIC-008 (Phase 6 — Notes) is still backlog —
 * adding the type now would be speculative: no store field references it, no
 * UI renders it, nothing validates against it. Add it when EPIC-008 opens.
 */

// A category or card id is user-facing (for defaults, the id doubles as the
// i18n key) rather than a generated Uuid — branded so it cannot be swapped
// with a Uuid or a Month at a call site by accident.
export type CategoryId = Branded<string, 'CategoryId'>
export type CardId = Branded<string, 'CardId'>

/**
 * A tag's id is its own normalised slug, not a surrogate `Uuid` — unique,
 * deterministic, immutable, and readable in the JSON export
 * (`docs/specs/tags.md`).
 *
 * The `Tag` entity itself, its store and its referential invariant belong to
 * EPIC-015. What lands here is only the reference an entry carries, because
 * the entries themselves are being shaped now and every field they gain later
 * is a migration with users on the other side of it.
 */
export type TagId = Branded<string, 'TagId'>

/** No invariant governs colour format in Phase 1 — branding it would buy nothing. */
export type HexColor = string

/**
 * Which of the monthly view's three columns a category answers to. Mandatory,
 * and the axis every category list groups on.
 *
 * No `subtype`: the design's `subtipo` splits expenses into fixed and variable,
 * which is derived — an expense is fixed when a rule produced it, i.e. it has a
 * `recurrenceId` (`docs/decisions.md`, "An expense is fixed when a rule produced
 * it") — and its third value ("cartão") is derived from `Expense.cardId` or an
 * installment occurrence. Storing either would give the same fact two homes.
 */
export type CategoryType = 'income' | 'expense' | 'savings'

/**
 * The three category types in the order every grouped list shows them — the
 * monthly view's column order: what came in, what went out, what was set aside.
 */
export const CATEGORY_TYPES = [
  'income',
  'expense',
  'savings',
] as const satisfies readonly CategoryType[]

/**
 * The protected system category of each type: cannot be renamed or deleted, and
 * is the reassignment target when another category *of that type* is deleted.
 * `domain/invariants.ts` checks every category list contains exactly one system
 * category per type, with these ids.
 *
 * One per type rather than one overall: a single global `other` is
 * expense-typed, so deleting an income category would file every income under
 * an expense category — an id that resolves, which is why invariant 3 cannot
 * catch it.
 */
export const SYSTEM_CATEGORY_IDS = {
  income: 'other-income' as CategoryId,
  expense: 'other-expense' as CategoryId,
  savings: 'other-savings' as CategoryId,
} as const satisfies Record<CategoryType, CategoryId>

export type Category = {
  id: CategoryId
  type: CategoryType
  /** Present only for user-created categories. Absent means the label comes from `t('categories.' + id)` — see the dual-label rule in 03-domain-model.md. */
  customLabel?: string
  color: HexColor
  icon: string | null
  isSystem: boolean
  order: number
}

export type CreditCard = {
  id: CardId
  name: string
  color: HexColor
  /** `null` = no limit; `0` is a distinct, valid state — never conflate the two. */
  limit: Cents | null
  order: number
}

/**
 * What every entry carries, whichever of the three it is.
 *
 * One name per concept: the free-text label was `description` on income and
 * expenses, `name` on cards, plans and goals, and `source` plus `note` on a
 * savings entry. It is `name` everywhere now — what the thing is — with
 * `description` for what is worth remembering later, read in the entry's info
 * panel and by search.
 *
 * `date` carries a day on all three: any screen listing income and expenses in
 * time order has nothing to sort half its rows by otherwise. No time of day —
 * the hour a user actually wants is "when did I enter this", which is
 * `createdAt`. Timestamps are the one kind of field that cannot be backfilled
 * honestly, which is why they land before the ledger has any data in it.
 */
type Entry = {
  id: Uuid
  month: Month
  date: IsoDate
  name: string
  description?: string
  amount: Cents
  /** Required on every entry, savings included — an entry with no category cannot be grouped, and every column groups. */
  categoryId: CategoryId
  createdAt: Timestamp
  updatedAt: Timestamp
}

export type Income = Entry & {
  tagIds?: TagId[]
  /**
   * The rule a stored entry is linked to. Nothing the app writes sets it — a
   * rule's rows are derived, never stored — so it only arrives from an import,
   * where invariant 15 holds it to an existing rule of the same kind that
   * leaves this month free (`docs/decisions.md`, "A rule's rows are derived,
   * never stored").
   */
  recurrenceId?: Uuid
}

export type Expense = Entry & {
  /**
   * The card a purchase entered on its own was paid with. It is part of that
   * card's bill for the month: it breaks a typed total (`CardBill`) down and
   * is never added to it.
   *
   * Optional, and checked like every other reference: present means it
   * resolves to an existing card (invariant 6). An optional field is exactly
   * where a dangling id survives an import unnoticed.
   */
  cardId?: CardId
  tagIds?: TagId[]
  /** As on `Income`. */
  recurrenceId?: Uuid
}

/** The range of `RecurrenceTemplate.day` — a day any month could have. */
export const MIN_DAY_OF_MONTH = 1
export const MAX_DAY_OF_MONTH = 31

export type RecurrenceTemplate = {
  name: string
  /**
   * The day of the month each occurrence falls on, 1–31. A month shorter than
   * that gets its last day instead — clamped on derivation, never stored
   * (`docs/decisions.md`, "A recurrence template carries its day of the
   * month").
   */
  day: number
  description?: string
  amount: Cents
  /** Required, income rules included — the row a rule expands into is an entry, and every entry carries a category. */
  categoryId: CategoryId
  /** Same reference, same invariant, as the expense a rule expands into. */
  cardId?: CardId
  tagIds?: TagId[]
}

/**
 * The optional template fields one month can take away: `null` in an override
 * is "none this month" — a rent paid without its card in March, a note dropped
 * for one bill (`docs/decisions.md`, "An override clears an optional field
 * with null"). A required field cannot be cleared, only replaced.
 */
export const CLEARABLE_TEMPLATE_KEYS = [
  'cardId',
  'description',
] as const satisfies readonly (keyof RecurrenceTemplate)[]

export type ClearableTemplateKey = (typeof CLEARABLE_TEMPLATE_KEYS)[number]

/**
 * What one month changes in its rule's template: a key left out is "as the
 * template", a value replaces it, and `null` on a clearable key removes it.
 */
export type RecurrenceOverride = Partial<Omit<RecurrenceTemplate, ClearableTemplateKey>> & {
  [K in ClearableTemplateKey]?: RecurrenceTemplate[K] | null
}

/** A single-month deviation from a Recurrence's template, or an omission. */
export type RecurrenceException = { skip: true } | { override: RecurrenceOverride }

/**
 * A recurring income or expense rule — the fact stored once, with occurrences
 * derived per month rather than materialised as N rows. `exceptions` covers a
 * single month diverging from the rule (a price change, a skipped bill) or
 * being cancelled outright; Phase 1 does not build the UI to create one by
 * hand — that lands with Phase 3 (Ledger).
 */
export type Recurrence = {
  id: Uuid
  kind: 'income' | 'expense'
  startMonth: Month
  /** `null` = open-ended. */
  endMonth: Month | null
  template: RecurrenceTemplate
  exceptions: Record<Month, RecurrenceException>
}

/** `03-domain-model.md` invariant: `2 <= totalInstallments <= 48`. */
export const MIN_TOTAL_INSTALLMENTS = 2
export const MAX_TOTAL_INSTALLMENTS = 48

export type Installment = {
  id: Uuid
  name: string
  description?: string
  /** Required — never empty. An installment with no card is P-11 in the predecessor. */
  cardId: CardId
  /** An expense category (invariant 3), as every expense has — it groups and charts the same way. */
  categoryId: CategoryId
  /**
   * The day of the month each instalment falls on, 1–31, clamped to a shorter
   * month the way a rule's is (invariant 14).
   */
  day: number
  totalInstallments: number
  amountPerInstallment: Cents
  startMonth: Month
  /** On the plan; every occurrence inherits it (`docs/specs/tags.md`). */
  tagIds?: TagId[]
}

/** Derived, never stored — present in month M when `0 <= monthDiff(startMonth, M) < totalInstallments`. */
export type InstallmentOccurrence = {
  installment: Installment
  /** 1-based. */
  number: number
  month: Month
  /** The plan's day in this month, clamped to its last day, as a rule's is. */
  date: IsoDate
}

/**
 * No `tagIds`: a `Goal` already models money set aside for something
 * (`docs/specs/tags.md`). `categoryId` answers what the money was set aside
 * *as*, `goalId` what it was set aside *for*, and most saving has no goal.
 */
export type SavingsEntry = Entry & {
  goalId?: Uuid
  /** `false` = forecast, `true` = actually transferred. Goal progress counts only confirmed entries. */
  confirmed: boolean
  /**
   * Where the money was left — "Conta Nubank", "Tesouro Selic" — as typed in
   * a goal contribution's "Local". Free text: the place is the user's own
   * name for it, never an entity of its own.
   */
  location?: string
  /**
   * The return the user noted for it — "100% CDI", "10,5% a.a.". Free text,
   * bookkeeping only: nothing parses or calculates with it
   * (`docs/decisions.md`, "A goal contribution is a confirmed savings entry").
   */
  yieldRate?: string
}

/**
 * What one card's bill came to in one month, as the user typed it. It includes
 * the instalments due and the entries on that card; what is left over is
 * derived (`domain/card-bills.ts`), never stored (`docs/decisions.md`, "A
 * card's bill is entered as one total"). At most one per card and month; zero
 * says the card had no bill, which no record at all does not.
 */
export type CardBill = {
  cardId: CardId
  month: Month
  total: Cents
}

export type Goal = {
  id: Uuid
  name: string
  icon: string
  color: HexColor
  targetAmount: Cents
  deadline?: Month
  status: 'active' | 'completed'
  /** Present iff `status === 'completed'` — enforced in `domain/invariants.ts`. */
  completedAt?: Timestamp
  createdAt: Timestamp
}
