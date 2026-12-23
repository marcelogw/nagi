import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import { reassignEntriesCategory, reassignRecurrencesCategory } from '@/domain/categories'
import { reassignEntriesCard, reassignRecurrencesCard } from '@/domain/creditCards'
import {
  findBill,
  reassignBillsCard,
  removeBill,
  setBill,
  type CardBillsByMonth,
} from '@/domain/card-bills'
import { now } from '@/domain/date'
import type {
  CardBill,
  CardId,
  CategoryId,
  Expense,
  Income,
  Installment,
  Recurrence,
  RecurrenceException,
  RecurrenceTemplate,
  SavingsEntry,
} from '@/domain/entities'
import { unlinkGoal as unlinkGoalDomain } from '@/domain/goals'
import { newId, type Uuid } from '@/domain/ids'
import {
  addEntry,
  clearException,
  deleteRuleFrom as deleteRuleFromDomain,
  editRuleFrom as editRuleFromDomain,
  makeEntry,
  makeRule,
  removeEntry,
  replaceRule,
  requireEntry,
  requireRule,
  setRuleEnd as setRuleEndDomain,
  updateEntry as updateEntryDomain,
  assertIncomeHasNoCard,
  assertLinksHold,
  type EntryChanges,
  type EntryDraft,
  type RuleDraft,
} from '@/domain/ledger'
import { laterMonth, lastMonthOfYear, type Month } from '@/domain/month'
import { setException, toRecurring, toSingle } from '@/domain/recurrence'
import { ledgerReferences } from '@/domain/references'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { LEDGER_MIGRATIONS } from '@/persistence/migrations'
import { createAdapterStorage } from '@/persistence/storage-adapter'
import { trackHydration } from './hydration'
import { assertNoNewDanglingReference } from './reference-targets'

export const LEDGER_STORAGE_KEY = 'nagi-ledger'

/**
 * Bumped to 2 by EPIC-005: a required category on every entry, and the horizon.
 * Bumped to 3 by #149: a recurrence template's day, and no `Expense.kind`.
 * Bumped to 4 by #208: each card's bill total, per month.
 */
export const LEDGER_STORE_VERSION = 4

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type LedgerData = {
  incomes: Record<Month, Income[]>
  expenses: Record<Month, Expense[]>
  savingsEntries: Record<Month, SavingsEntry[]>
  recurrences: Recurrence[]
  /** The bill totals the user typed, at most one per card and month. */
  cardBills: CardBillsByMonth
  /**
   * How far ahead the app derives and navigates. A recurrence is one rule with
   * occurrences derived per month and can be open-ended, so without a bound
   * "the total for this tag" is an unbounded sum.
   *
   * Ledger state, not a setting: `settings-store` persists to localStorage and
   * is absent from the snapshot, and a horizon outside the backup means a
   * restore silently changes what every open rule expands into — the same data
   * yielding a different set of rows. It is domain state that happens to be
   * user-adjustable.
   */
  horizon: Month
}

/** Income or expense — the two kinds a rule has, and the two entry collections the CRUD below serves. */
export type EntryKind = Recurrence['kind']

/** The stored entry of each kind. */
export type EntryOf<K extends EntryKind> = K extends 'income' ? Income : Expense

/** Income is not paid by card (invariant 16): its draft and its changes name none. */
type NoCard = { cardId?: never }

/** What creating an entry of `kind` takes. */
//
// Not distributive (`[K]`): a caller holding a kind typed as the whole
// `EntryKind` union gets the strictest shape — no card — instead of the union
// of both, which would let an expense draft with a card through as income.
export type DraftOf<K extends EntryKind> = [K] extends ['expense']
  ? EntryDraft<Expense>
  : EntryDraft<Income> & NoCard

/** What editing an entry of `kind` may change. */
export type ChangesOf<K extends EntryKind> = [K] extends ['expense']
  ? EntryChanges<Expense>
  : EntryChanges<Income> & NoCard

/** The `LedgerData` collection holding each kind's entries. */
export const ENTRY_COLLECTION = {
  income: 'incomes',
  expense: 'expenses',
} as const satisfies Record<EntryKind, keyof LedgerData>

export type LedgerState = LedgerData & {
  /** A single entry, filed under the month of its date. */
  createEntry: <K extends EntryKind>(kind: K, draft: DraftOf<K>) => EntryOf<K>
  /** Changes a single entry; a new date in another month moves it there. `undefined` clears an optional field. */
  updateEntry: <K extends EntryKind>(kind: K, month: Month, id: Uuid, changes: ChangesOf<K>) => void
  deleteEntry: (kind: EntryKind, month: Month, id: Uuid) => void

  /**
   * "Guardou": a savings entry, filed under the month of its date. The entry
   * form saves one `confirmed`, with no goal ("Phase 3 saves a confirmed
   * savings entry from the third segment").
   */
  createSavingsEntry: (draft: EntryDraft<SavingsEntry>) => SavingsEntry
  /** Changes a savings entry; a new date in another month moves it there. */
  updateSavingsEntry: (month: Month, id: Uuid, changes: EntryChanges<SavingsEntry>) => void
  deleteSavingsEntry: (month: Month, id: Uuid) => void

  /** Types or replaces what a card's bill came to in a month; its instalments and entries are part of it. */
  setCardBill: (bill: CardBill) => void
  /** Takes a typed total away, so the month counts what is known. Returns it, for an undo; `undefined` if none. */
  deleteCardBill: (month: Month, cardId: CardId) => CardBill | undefined

  /** "Todo mês" on a new entry: a rule from its start month, with no exceptions. */
  createRule: (draft: RuleDraft) => Recurrence
  /**
   * "Só <mês>": an override, a skip, or `null` to follow the rule again
   * ("Restaurar"). Returns the month's previous exception, so a skip's Desfazer
   * can put back exactly what was there.
   */
  setRuleException: (
    id: Uuid,
    month: Month,
    exception: RecurrenceException | null,
  ) => RecurrenceException | undefined
  /**
   * "<mês> em diante" on edit: the rule itself at its first month, a split after
   * it. Returns what replaced the rule — the rule covering `month` last — so a
   * caller can move that rule's end in the same save.
   */
  editRuleFrom: (id: Uuid, month: Month, template: RecurrenceTemplate) => Recurrence[]
  /** "<mês> em diante" on delete: closes the rule at M−1, or deletes it at its first month. */
  deleteRuleFrom: (id: Uuid, month: Month) => void
  /** Moves the rule's end; asks no scope question. */
  setRuleEnd: (id: Uuid, endMonth: Month | null) => void
  /** Single → recurring: the entry becomes the first month of a new rule. */
  convertToRule: (
    kind: EntryKind,
    month: Month,
    entryId: Uuid,
    endMonth: Month | null,
  ) => Recurrence
  /** Recurring → single at `month`: the rule closes at M−1 (or goes, at its first month), and M becomes an entry. */
  convertToEntry: (id: Uuid, month: Month) => Income | Expense

  /** Reassigns every entry and recurrence reference from `fromId` to `toId` — used when a category is deleted. */
  reassignCategory: (fromId: CategoryId, toId: CategoryId) => void
  /**
   * The same, for a card — used when a credit card is deleted, alongside
   * `planning-store.reassignCard`. `installments` are the plans as they were
   * before that call: merging two bills needs each card's own.
   */
  reassignCard: (fromId: CardId, toId: CardId, installments: readonly Installment[]) => void
  /** Takes `goalId` off every savings entry set aside for it, keeping the entries — used when a goal is deleted. */
  unlinkGoal: (goalId: Uuid) => void
  /**
   * Pushes the horizon out to `month` when it falls short of it — what saving
   * an installment plan that ends past the horizon does ("The horizon is
   * ledger state, not a setting"). Never pulls it back.
   */
  coverHorizon: (month: Month) => void
}

export const useLedgerStore = create<LedgerState>()(
  persist(
    immer<LedgerState>((rawSet, get) => {
      // Every write goes through here, but for the reassignments a deletion
      // makes: invariant 15 is checked on the state it would leave, as is that
      // nothing it adds names a missing category, card or goal. A refused
      // change throws before anything is written.
      const set = (partial: Partial<LedgerData>) => {
        const next = { ...get(), ...partial }
        assertLinksHold(
          [
            { kind: 'income', byMonth: next.incomes },
            { kind: 'expense', byMonth: next.expenses },
          ],
          next.recurrences,
        )
        assertIncomeHasNoCard(next.incomes, next.recurrences)
        assertNoNewDanglingReference(ledgerReferences(get()), ledgerReferences(next))
        rawSet(partial)
      }
      return {
        incomes: {},
        expenses: {},
        savingsEntries: {},
        recurrences: [],
        cardBills: {},
        // A fresh install looks to the end of the current year; the user moves it
        // forward deliberately from there.
        horizon: lastMonthOfYear(),

        coverHorizon: (month) => {
          const horizon = laterMonth(get().horizon, month)
          if (horizon !== get().horizon) set({ horizon })
        },

        // Every action computes from `get()` through `domain/ledger.ts` and only
        // then writes: a domain error throws before `set`, so a refused change
        // leaves the state exactly as it was.

        createEntry: (kind, draft) => {
          const entry = makeEntry<Income | Expense>(draft, newId(), now()) as EntryOf<typeof kind>
          const key = ENTRY_COLLECTION[kind]
          const next = addEntry<Income | Expense>(get()[key], entry)
          set({ [key]: next })
          return entry
        },

        updateEntry: (kind, month, id, changes) => {
          const key = ENTRY_COLLECTION[kind]
          const next = updateEntryDomain<Income | Expense>(get()[key], month, id, changes, now())
          set({ [key]: next })
        },

        deleteEntry: (kind, month, id) => {
          const key = ENTRY_COLLECTION[kind]
          set({ [key]: removeEntry<Income | Expense>(get()[key], month, id) })
        },

        createSavingsEntry: (draft) => {
          const entry = makeEntry<SavingsEntry>(draft, newId(), now())
          set({ savingsEntries: addEntry(get().savingsEntries, entry) })
          return entry
        },

        updateSavingsEntry: (month, id, changes) => {
          set({
            savingsEntries: updateEntryDomain(get().savingsEntries, month, id, changes, now()),
          })
        },

        deleteSavingsEntry: (month, id) => {
          set({ savingsEntries: removeEntry(get().savingsEntries, month, id) })
        },

        setCardBill: (bill) => {
          set({ cardBills: setBill(get().cardBills, bill) })
        },

        deleteCardBill: (month, cardId) => {
          const current = get().cardBills
          const previous = findBill(current, month, cardId)
          if (previous) set({ cardBills: removeBill(current, month, cardId) })
          return previous
        },

        createRule: (draft) => {
          const rule = makeRule(draft, newId())
          set({ recurrences: [...get().recurrences, rule] })
          return rule
        },

        setRuleException: (id, month, exception) => {
          const rules = get().recurrences
          const rule = requireRule(rules, id)
          const previous = rule.exceptions[month]
          const next =
            exception === null ? clearException(rule, month) : setException(rule, month, exception)
          set({ recurrences: replaceRule(rules, id, [next]) })
          return previous
        },

        editRuleFrom: (id, month, template) => {
          const rules = get().recurrences
          const replacement = editRuleFromDomain(requireRule(rules, id), month, template, newId())
          set({ recurrences: replaceRule(rules, id, replacement) })
          return replacement
        },

        deleteRuleFrom: (id, month) => {
          const rules = get().recurrences
          const replacement = deleteRuleFromDomain(requireRule(rules, id), month)
          set({ recurrences: replaceRule(rules, id, replacement) })
        },

        setRuleEnd: (id, endMonth) => {
          const rules = get().recurrences
          set({
            recurrences: replaceRule(rules, id, [
              setRuleEndDomain(requireRule(rules, id), endMonth),
            ]),
          })
        },

        convertToRule: (kind, month, entryId, endMonth) => {
          const key = ENTRY_COLLECTION[kind]
          const state = get()
          const entry = requireEntry<Income | Expense>(state[key], month, entryId)
          const source =
            kind === 'income'
              ? { kind: 'income' as const, entry: entry as Income }
              : { kind: 'expense' as const, entry: entry as Expense }
          const rule = toRecurring(source, endMonth, newId())
          set({
            [key]: removeEntry<Income | Expense>(state[key], month, entryId),
            recurrences: [...state.recurrences, rule],
          })
          return rule
        },

        convertToEntry: (id, month) => {
          const state = get()
          const rule = requireRule(state.recurrences, id)
          const { recurrence, entry } = toSingle(rule, month, newId(), now())
          const key = ENTRY_COLLECTION[entry.kind]
          set({
            recurrences: replaceRule(
              state.recurrences,
              id,
              recurrence === null ? [] : [recurrence],
            ),
            [key]: addEntry<Income | Expense>(state[key], entry.entry),
          })
          return entry.entry
        },

        reassignCategory: (fromId, toId) => {
          rawSet((state) => {
            // All four collections, not just expenses: income and savings
            // entries each carry a required category, so skipping either leaves
            // it on an id the deletion just removed (invariant 3).
            state.incomes = reassignEntriesCategory(state.incomes, fromId, toId)
            state.expenses = reassignEntriesCategory(state.expenses, fromId, toId)
            state.savingsEntries = reassignEntriesCategory(state.savingsEntries, fromId, toId)
            state.recurrences = reassignRecurrencesCategory(state.recurrences, fromId, toId)
          })
        },

        reassignCard: (fromId, toId, installments) => {
          const cardBills = reassignBillsCard({ ...get(), installments }, fromId, toId)
          rawSet((state) => {
            // Only expenses, recurrence templates and bills hold a card id on
            // this side — income and savings are not paid by card.
            state.cardBills = cardBills
            state.expenses = reassignEntriesCard(state.expenses, fromId, toId)
            state.recurrences = reassignRecurrencesCard(state.recurrences, fromId, toId)
          })
        },

        unlinkGoal: (goalId) => {
          const current = get().savingsEntries
          const savingsEntries = unlinkGoalDomain(current, goalId)
          if (savingsEntries !== current) set({ savingsEntries })
        },
      }
    }),
    {
      name: LEDGER_STORAGE_KEY,
      storage: createAdapterStorage(indexedDbAdapter),
      onRehydrateStorage: trackHydration(LEDGER_STORAGE_KEY),
      version: LEDGER_STORE_VERSION,
      migrate: (persistedState, version) =>
        migrate({
          key: LEDGER_STORAGE_KEY,
          storedVersion: version,
          targetVersion: LEDGER_STORE_VERSION,
          state: persistedState as LedgerState,
          now: Date.now,
          adapter: indexedDbAdapter,
          migrations: LEDGER_MIGRATIONS,
        }),
    },
  ),
)
