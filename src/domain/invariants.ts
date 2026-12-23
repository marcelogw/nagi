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
import {
  MAX_DAY_OF_MONTH,
  MAX_TOTAL_INSTALLMENTS,
  MIN_DAY_OF_MONTH,
  MIN_TOTAL_INSTALLMENTS,
  SYSTEM_CATEGORY_IDS,
} from './entities'
import { isIsoDate, monthOfDate } from './date'
import type { Uuid } from './ids'
import { isCents } from './money'
import { diffMonths, isMonth, type Month } from './month'
import { covers, producesRowIn, unclearableNullKeys, undefinedOverrideKeys } from './recurrence'

/**
 * The three Phase 1 stores' state, combined into the one shape the JSON
 * importer validates against before committing anything. `Note` has no field
 * here — see the comment on its omission in `entities.ts`.
 */
export type DomainState = {
  categories: Category[]
  creditCards: CreditCard[]
  incomes: Record<string, Income[]>
  expenses: Record<string, Expense[]>
  savingsEntries: Record<string, SavingsEntry[]>
  recurrences: Recurrence[]
  installments: Installment[]
  goals: Goal[]
  cardBills: Record<string, CardBill[]>
  horizon: Month
}

export type Violation = {
  entity: string
  id: string
  reason: string
}

export type ValidationResult = { ok: true } | { ok: false; violations: Violation[] }

/** Whether a rule's range can be judged at all — `covers` throws on a malformed month. */
function isWellFormedRange(rule: Recurrence): boolean {
  return isMonth(rule.startMonth) && (rule.endMonth === null || isMonth(rule.endMonth))
}

/**
 * Checks every invariant listed in `03-domain-model.md` against a full
 * Phase 1 state and returns *every* violation found, not just the first —
 * an import that fails needs to tell the user everything wrong with the
 * payload in one pass, not make them fix and retry ten times.
 *
 * Single validator for Phase 1 by design (confirmed with agy-tech-leader):
 * Phases 2-5 can delegate rule checks here to per-entity modules
 * (`domain/categories.ts`, `domain/recurrence.ts`, …) as those modules are
 * built — nothing about this shape blocks that, and splitting it now would
 * be delegating to files that don't exist yet.
 */
export function validate(state: DomainState): ValidationResult {
  const violations: Violation[] = []
  const report = (entity: string, id: string, reason: string) =>
    violations.push({ entity, id, reason })

  const categoryTypes = new Map(state.categories.map((c) => [c.id, c.type]))
  const cardIds = new Set(state.creditCards.map((c) => c.id))
  const goalIds = new Set(state.goals.map((g) => g.id))
  const rulesById = new Map(state.recurrences.map((r) => [r.id, r]))

  // Invariant 1 — every Month key used anywhere is well-formed.
  const checkMonthKey = (entity: string, id: string, key: string) => {
    if (!isMonth(key)) report(entity, id, `not a well-formed month: ${key}`)
  }

  // Invariant 17 — ids are unique within a collection, and a name is text. What
  // reads these assumes both: a list keys on the id, a sort compares the names.
  const checkRows = (entity: string, rows: { id: string; name?: unknown }[], named = true) => {
    const seen = new Set<string>()
    for (const row of rows) {
      if (seen.has(row.id)) report(entity, row.id, 'id is not unique')
      seen.add(row.id)
      if (named && typeof row.name !== 'string') report(entity, row.id, 'name is not text')
    }
  }
  checkRows('Category', state.categories, false)
  checkRows('CreditCard', state.creditCards)
  checkRows('Installment', state.installments)
  checkRows('Goal', state.goals)
  checkRows('Income', Object.values(state.incomes).flat())
  checkRows('Expense', Object.values(state.expenses).flat())
  checkRows('SavingsEntry', Object.values(state.savingsEntries).flat())
  checkRows('Recurrence', state.recurrences, false)
  for (const { id, template } of state.recurrences) {
    if (typeof template.name !== 'string') report('Recurrence', id, 'name is not text')
  }

  // Invariant 18 — an entry is filed under the month of its own date.
  const checkFiling = (
    entity: string,
    key: string,
    entry: { id: string; month: Month; date: unknown },
  ) => {
    if (!isIsoDate(entry.date)) {
      report(entity, entry.id, `not a calendar date: ${String(entry.date)}`)
    } else if (entry.month !== key || monthOfDate(entry.date) !== key) {
      report(entity, entry.id, `dated ${entry.date} (${entry.month}) but filed under ${key}`)
    }
  }

  // Invariant 2 — every amount is a non-negative integer.
  const checkAmount = (entity: string, id: string, amount: unknown) => {
    if (!isCents(amount) || amount < 0) {
      report(entity, id, `amount is not a non-negative integer: ${String(amount)}`)
    }
  }

  // Invariant 3 — categoryId resolves to an existing category, *of the entry's
  // own type*. Resolving is not enough on its own: an income filed under an
  // expense category is a live id, and the whole reason the type exists is
  // that every column groups on it.
  const checkCategory = (
    entity: string,
    id: string,
    categoryId: CategoryId,
    expected: CategoryType,
  ) => {
    const type = categoryTypes.get(categoryId)
    if (type === undefined) {
      report(entity, id, `categoryId does not resolve to a category: ${categoryId}`)
    } else if (type !== expected) {
      report(entity, id, `categoryId "${categoryId}" is a ${type} category, not ${expected}`)
    }
  }

  // Invariant 6 — a cardId, wherever it appears, resolves to an existing card.
  const checkCard = (entity: string, id: string, cardId: CardId | undefined) => {
    if (cardId !== undefined && !cardIds.has(cardId)) {
      report(entity, id, `cardId does not resolve to a card: ${cardId}`)
    }
  }

  // Invariant 15 — a stored entry's recurrenceId resolves to an existing rule
  // of the entry's own kind, in a month that rule does not already fill.
  // Occurrences are derived and never stored (`docs/decisions.md`, "A rule's
  // rows are derived, never stored"), so a month's read is its stored entries
  // plus `expandMonth` — and that sum counts a row twice the moment a stored
  // entry is also its rule's occurrence. A dangling id is the same defect as a
  // dangling category: invisible until something follows it.
  const checkRecurrenceLink = (
    entity: string,
    entry: { id: string; month: Month; recurrenceId?: Uuid },
    kind: Recurrence['kind'],
  ) => {
    if (entry.recurrenceId === undefined) return
    const rule = rulesById.get(entry.recurrenceId)
    if (rule === undefined) {
      report(entity, entry.id, `recurrenceId does not resolve to a rule: ${entry.recurrenceId}`)
    } else if (rule.kind !== kind) {
      report(entity, entry.id, `recurrenceId "${rule.id}" is a ${rule.kind} rule, not ${kind}`)
    } else if (
      isWellFormedRange(rule) &&
      isMonth(entry.month) &&
      producesRowIn(rule, entry.month)
    ) {
      report(entity, entry.id, `rule ${rule.id} already produces the row for ${entry.month}`)
    }
  }

  for (const [key, rows] of Object.entries(state.incomes)) {
    checkMonthKey('Income', key, key)
    for (const income of rows) {
      checkFiling('Income', key, income)
      checkAmount('Income', income.id, income.amount)
      checkMonthKey('Income', income.id, income.month)
      checkCategory('Income', income.id, income.categoryId, 'income')
      checkRecurrenceLink('Income', income, 'income')
      // Invariant 16 — income is not paid by card.
      if ((income as { cardId?: unknown }).cardId !== undefined) {
        report('Income', income.id, 'income names a card')
      }
    }
  }

  for (const [key, rows] of Object.entries(state.expenses)) {
    checkMonthKey('Expense', key, key)
    for (const expense of rows) {
      checkFiling('Expense', key, expense)
      checkAmount('Expense', expense.id, expense.amount)
      checkMonthKey('Expense', expense.id, expense.month)
      checkCategory('Expense', expense.id, expense.categoryId, 'expense')
      checkCard('Expense', expense.id, expense.cardId)
      checkRecurrenceLink('Expense', expense, 'expense')
    }
  }

  // Invariant 19 — a card has at most one bill total per month, filed under it.
  for (const [key, bills] of Object.entries(state.cardBills)) {
    checkMonthKey('CardBill', key, key)
    const seen = new Set<CardId>()
    for (const bill of bills) {
      const id = `${bill.cardId}/${key}`
      if (bill.month !== key) report('CardBill', id, `is of ${bill.month} but filed under ${key}`)
      if (seen.has(bill.cardId)) report('CardBill', id, 'the card already has a total this month')
      seen.add(bill.cardId)
      if (typeof bill.cardId !== 'string') report('CardBill', id, 'names no card')
      checkCard('CardBill', id, bill.cardId)
      checkAmount('CardBill', id, bill.total)
    }
  }

  for (const [key, rows] of Object.entries(state.savingsEntries)) {
    checkMonthKey('SavingsEntry', key, key)
    for (const entry of rows) {
      checkFiling('SavingsEntry', key, entry)
      checkAmount('SavingsEntry', entry.id, entry.amount)
      checkMonthKey('SavingsEntry', entry.id, entry.month)
      checkCategory('SavingsEntry', entry.id, entry.categoryId, 'savings')
      // Invariant 9 — SavingsEntry.goalId, when present, resolves to an existing goal.
      if (entry.goalId !== undefined && !goalIds.has(entry.goalId)) {
        report('SavingsEntry', entry.id, `goalId does not resolve to a goal: ${entry.goalId}`)
      }
    }
  }

  // Invariant 4 — exactly one isSystem category *per type*, with that type's id.
  // Per type rather than one overall (`decisions.md`, 2026-08-16): the delete
  // reassignment picks its target by the deleted category's own type, so a
  // missing one leaves an income with nowhere to go that is not an expense.
  for (const [type, systemId] of Object.entries(SYSTEM_CATEGORY_IDS)) {
    const systemCategories = state.categories.filter((c) => c.isSystem && c.type === type)
    if (systemCategories.length !== 1) {
      report(
        'Category',
        systemId,
        `expected exactly one system category of type "${type}", found ${systemCategories.length}`,
      )
    } else if (systemCategories[0]?.id !== systemId) {
      report(
        'Category',
        systemCategories[0]?.id ?? systemId,
        `the system category of type "${type}" must have id "${systemId}"`,
      )
    }
  }

  for (const { id, type } of state.categories) {
    if (!(type in SYSTEM_CATEGORY_IDS)) report('Category', id, `unknown type: ${String(type)}`)
  }

  // Invariant 5 — order is contiguous from 0, per collection.
  const checkContiguousOrder = (entity: string, items: { id: string; order: number }[]) => {
    const orders = items.map((i) => i.order).toSorted((a, b) => a - b)
    orders.forEach((value, index) => {
      if (value !== index) {
        report(
          entity,
          items.find((i) => i.order === value)?.id ?? '(unknown)',
          `order is not contiguous from 0: got [${orders.join(', ')}]`,
        )
      }
    })
  }
  checkContiguousOrder('Category', state.categories)
  checkContiguousOrder('CreditCard', state.creditCards)

  // Invariant 14 — a template's day, an override's when it names one, and an
  // installment plan's are an integer from 1 to 31. Anything else has no date
  // to clamp to: the month would expand into a row with no day, or one that
  // does not exist.
  const checkDay = (entity: string, id: string, day: unknown) => {
    if (
      typeof day !== 'number' ||
      !Number.isInteger(day) ||
      day < MIN_DAY_OF_MONTH ||
      day > MAX_DAY_OF_MONTH
    ) {
      report(
        entity,
        id,
        `day is not an integer in [${MIN_DAY_OF_MONTH}, ${MAX_DAY_OF_MONTH}]: ${String(day)}`,
      )
    }
  }

  for (const installment of state.installments) {
    checkCard('Installment', installment.id, installment.cardId)
    checkCategory('Installment', installment.id, installment.categoryId, 'expense')
    checkDay('Installment', installment.id, installment.day)
    // Invariant 7 — 2 <= totalInstallments <= 48, integer.
    const n = installment.totalInstallments
    if (!Number.isInteger(n) || n < MIN_TOTAL_INSTALLMENTS || n > MAX_TOTAL_INSTALLMENTS) {
      report(
        'Installment',
        installment.id,
        `totalInstallments out of range [${MIN_TOTAL_INSTALLMENTS}, ${MAX_TOTAL_INSTALLMENTS}]: ${n}`,
      )
    }
    checkAmount('Installment', installment.id, installment.amountPerInstallment)
    checkMonthKey('Installment', installment.id, installment.startMonth)
  }

  for (const recurrence of state.recurrences) {
    if (recurrence.kind !== 'income' && recurrence.kind !== 'expense') {
      report('Recurrence', recurrence.id, `unknown kind: ${String(recurrence.kind)}`)
    }
    checkMonthKey('Recurrence', recurrence.id, recurrence.startMonth)
    checkAmount('Recurrence', recurrence.id, recurrence.template.amount)
    checkDay('Recurrence', recurrence.id, recurrence.template.day)
    // A rule's template outlives every row it has already expanded into, so a
    // category it points at has to hold on its own — invariant 3 over the
    // template, with the rule's own kind as the expected type.
    checkCategory('Recurrence', recurrence.id, recurrence.template.categoryId, recurrence.kind)
    checkCard('Recurrence', recurrence.id, recurrence.template.cardId)
    // Invariant 16 — an income rule names no card, in its template or in any
    // override: either would expand into an income on a card bill.
    if (recurrence.kind === 'income') {
      const overrides = Object.values(recurrence.exceptions).flatMap((e) =>
        'override' in e ? [e.override] : [],
      )
      if ([recurrence.template, ...overrides].some((t) => t.cardId != null)) {
        report('Recurrence', recurrence.id, 'income rule names a card')
      }
    }
    // An override is the template for its one month, so what it names holds to
    // the same rules — unchecked, a dangling id here survives every load and
    // surfaces only when that month expands.
    for (const exception of Object.values(recurrence.exceptions)) {
      // Invariant 13 — an exception is a skip or an override, never both, and
      // an override names no key as undefined. Both at once leaves expansion
      // to pick one silently; an undefined key erases the template's field
      // (`domain/recurrence.ts`, `UndefinedOverrideKeyError`).
      if ('skip' in exception && 'override' in exception) {
        report('Recurrence', recurrence.id, 'exception is both a skip and an override')
      }
      if ('skip' in exception) continue
      for (const key of undefinedOverrideKeys(exception.override)) {
        report('Recurrence', recurrence.id, `override sets ${key} to undefined`)
      }
      // ...and `null` only on an optional field: a month can drop its card or
      // its note, never its name, day, amount or category.
      for (const key of unclearableNullKeys(exception.override)) {
        report('Recurrence', recurrence.id, `override clears ${key}, which cannot be cleared`)
      }
      const { amount, categoryId, cardId, day } = exception.override
      if (amount !== undefined) checkAmount('Recurrence', recurrence.id, amount)
      if (day !== undefined) checkDay('Recurrence', recurrence.id, day)
      if (categoryId !== undefined) {
        checkCategory('Recurrence', recurrence.id, categoryId, recurrence.kind)
      }
      checkCard('Recurrence', recurrence.id, cardId ?? undefined)
    }
    // Invariant 12 — every exception key sits inside the rule's range.
    // Outside it, an exception says what startMonth/endMonth already say, and
    // one fact gets two homes (`domain/recurrence.ts`, `covers`). Judged only
    // over well-formed months: `covers` throws on a malformed one, and
    // invariant 1 already reports it.
    const rangeIsWellFormed = isWellFormedRange(recurrence)
    for (const key of Object.keys(recurrence.exceptions)) {
      checkMonthKey('Recurrence', recurrence.id, key)
      if (rangeIsWellFormed && isMonth(key) && !covers(recurrence, key)) {
        report('Recurrence', recurrence.id, `exception outside its range: ${key}`)
      }
    }
    // Invariant 8 — a closed Recurrence has endMonth >= startMonth.
    if (recurrence.endMonth !== null) {
      checkMonthKey('Recurrence', recurrence.id, recurrence.endMonth)
      if (isMonth(recurrence.startMonth) && isMonth(recurrence.endMonth)) {
        if (diffMonths(recurrence.startMonth, recurrence.endMonth) < 0) {
          report(
            'Recurrence',
            recurrence.id,
            `endMonth (${recurrence.endMonth}) precedes startMonth (${recurrence.startMonth})`,
          )
        }
      }
    }
  }

  // Invariant 11 — the horizon is a well-formed month. It bounds every
  // derivation the app performs, so a malformed one makes every open rule
  // expand into nothing rather than fail loudly.
  checkMonthKey('Horizon', '(horizon)', state.horizon)

  for (const card of state.creditCards) {
    if (card.limit !== null) checkAmount('CreditCard', card.id, card.limit)
  }

  for (const goal of state.goals) {
    checkAmount('Goal', goal.id, goal.targetAmount)
    if (goal.deadline !== undefined) checkMonthKey('Goal', goal.id, goal.deadline)
    if (goal.status !== 'active' && goal.status !== 'completed') {
      report('Goal', goal.id, `unknown status: ${String(goal.status)}`)
    }
    // Invariant 10 — Goal.completedAt is present iff status === 'completed'.
    const hasCompletedAt = goal.completedAt !== undefined
    const isCompleted = goal.status === 'completed'
    if (hasCompletedAt !== isCompleted) {
      report(
        'Goal',
        goal.id,
        `completedAt must be present iff status is "completed" (status: ${goal.status}, completedAt: ${String(goal.completedAt)})`,
      )
    }
  }

  return violations.length === 0 ? { ok: true } : { ok: false, violations }
}
