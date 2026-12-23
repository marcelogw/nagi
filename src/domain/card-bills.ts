import { InvalidCardReassignmentError } from './creditCards'
import { dateInMonth } from './date'
import {
  MAX_DAY_OF_MONTH,
  type CardBill,
  type CardId,
  type Expense,
  type Installment,
  type Recurrence,
} from './entities'
import { monthRows, type BillRow, type ExpenseRow, type MonthRow } from './ledger'
import { add, isCents, subtract, ZERO_CENTS, type Cents } from './money'
import { laterMonth, type Month } from './month'
import { rowCardId } from './monthly-view'
import { rowsTotal } from './totals'

/**
 * A card's bill as one typed total (`docs/decisions.md`, "A card's bill is
 * entered as one total"). The instalments due and the entries on the card are
 * part of it, so what a month adds for the bill is only the remainder: the
 * rows then sum to the total, counted once, wherever a month is summed.
 */

export type CardBillsByMonth = Record<Month, CardBill[]>

/** Thrown when a bill's total is not a non-negative integer (invariant 2). */
export class InvalidBillTotalError extends Error {
  constructor(total: number) {
    super(`A card bill's total is not a non-negative integer: ${total}`)
    this.name = 'InvalidBillTotalError'
  }
}

/** What a month already holds of a card's bill: its instalments and its entries, rules included. */
export function knownOnCard(rows: readonly ExpenseRow[], cardId: CardId): Cents {
  return rowsTotal(rows.filter((row) => row.source !== 'bill' && rowCardId(row) === cardId))
}

/**
 * A month's expense rows and, after them, one remainder per typed bill. A bill
 * whose total is covered keeps its row at zero: it is where the total is read
 * and changed. It is dated the last day of the month, since no day is recorded.
 */
export function withBillRemainders(
  rows: readonly MonthRow<Expense>[],
  bills: readonly CardBill[] | undefined,
): ExpenseRow[] {
  return [
    ...rows,
    ...(bills ?? []).map((bill): BillRow => {
      const known = knownOnCard(rows, bill.cardId)
      return {
        source: 'bill',
        date: dateInMonth(bill.month, MAX_DAY_OF_MONTH),
        bill,
        known,
        remainder: known > bill.total ? ZERO_CENTS : subtract(bill.total, known),
      }
    }),
  ]
}

/** Whether what is on the card already exceeds the typed total — "the total looks too low". */
export function isTotalTooLow({ bill, known }: Pick<BillRow, 'bill' | 'known'>): boolean {
  return known > bill.total
}

export function findBill(
  bills: CardBillsByMonth,
  month: Month,
  cardId: CardId,
): CardBill | undefined {
  return bills[month]?.find((bill) => bill.cardId === cardId)
}

/** `bills` with this card and month's total typed or replaced. */
export function setBill(bills: CardBillsByMonth, bill: CardBill): CardBillsByMonth {
  if (!isCents(bill.total) || bill.total < 0) throw new InvalidBillTotalError(bill.total)
  const inMonth = bills[bill.month] ?? []
  const next = findBill(bills, bill.month, bill.cardId)
    ? inMonth.map((current) => (current.cardId === bill.cardId ? bill : current))
    : [...inMonth, bill]
  return { ...bills, [bill.month]: next }
}

/** `bills` without this card and month's total; the same object when there is none. */
export function removeBill(
  bills: CardBillsByMonth,
  month: Month,
  cardId: CardId,
): CardBillsByMonth {
  if (!findBill(bills, month, cardId)) return bills
  const { [month]: inMonth = [], ...others } = bills
  const left = inMonth.filter((bill) => bill.cardId !== cardId)
  return left.length > 0 ? { ...others, [month]: left } : others
}

/** What puts a row on a card, before a deletion moves it. */
type CardRecords = {
  cardBills: CardBillsByMonth
  expenses: Record<Month, Expense[]>
  recurrences: readonly Recurrence[]
  installments: readonly Installment[]
  horizon: Month
}

/**
 * The bills once everything on `fromId` moves to `toId`, for a card's
 * deletion. Where either card has a total that month, the merged bill is what
 * the two counted for together, so no month's total changes: keeping one total
 * alone would swallow the other card's rows.
 */
export function reassignBillsCard(
  records: CardRecords,
  fromId: CardId,
  toId: CardId,
): CardBillsByMonth {
  if (fromId === toId) throw new InvalidCardReassignmentError(fromId)
  const { cardBills, expenses, recurrences, installments, horizon } = records
  return Object.fromEntries(
    Object.entries(cardBills).map(([key, bills]) => {
      const month = key as Month
      const isEither = ({ cardId }: CardBill) => cardId === fromId || cardId === toId
      if (!bills.some(isEither)) return [month, bills]
      const until = laterMonth(horizon, month)
      const rows = withBillRemainders(
        monthRows<Expense>(expenses[month], recurrences, 'expense', month, until, installments),
        bills,
      )
      const counted = (cardId: CardId) => rowsTotal(rows.filter((row) => rowCardId(row) === cardId))
      const merged: CardBill = { cardId: toId, month, total: add(counted(fromId), counted(toId)) }
      return [month, [...bills.filter((bill) => !isEither(bill)), merged]]
    }),
  )
}
