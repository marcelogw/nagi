import {
  overrideFor,
  withEdits,
  type KindedChanges,
  type KindedDraft,
  type SavePlan,
} from '@/domain/entry-form'
import { lastInstallmentMonth } from '@/domain/installments'
import type { Month } from '@/domain/month'
import type { Uuid } from '@/domain/ids'
import { requireRule } from '@/domain/ledger'
import { effectiveTemplate, MonthOutsideRecurrenceError, producesRowIn } from '@/domain/recurrence'
import { referencesOf, type Reference } from '@/domain/references'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { assertReferencesExist } from '@/stores/reference-targets'

/** The scope question's answer: "Só <mês>" or "<mês> em diante". */
export type EditScope = 'month' | 'onwards'

/** The category and card a plan would write, on whichever part of it carries them. */
function planReferences(plan: SavePlan): Reference[] {
  switch (plan.action) {
    case 'createEntry':
      return referencesOf(plan.draft, plan.kind)
    case 'createRule':
      return referencesOf(plan.draft.template, plan.draft.kind)
    case 'createInstallment':
      return referencesOf(plan.draft, 'expense')
    case 'updateInstallment':
      return referencesOf(plan.changes, 'expense')
    case 'createSavingsEntry':
      return referencesOf(plan.draft, 'savings')
    case 'updateSavingsEntry':
      return referencesOf(plan.changes, 'savings')
    case 'updateEntry':
    case 'convertToEntry':
      return referencesOf(plan.changes, plan.kind)
    case 'editRule': {
      const { kind } = requireRule(useLedgerStore.getState().recurrences, plan.ruleId)
      return referencesOf(plan.edits ?? {}, kind)
    }
  }
}

/**
 * Runs a save plan against the ledger store. `scope` is the scope question's
 * answer, and is read only by an `editRule` plan that asked it.
 *
 * Each step is one store action, so a save is as many writes as it has steps.
 * They run back to back in one event handler: nothing renders between them.
 * Another tab may have changed the data since the form opened, or since the
 * scope question was asked: throws before the first write when a category or
 * card the plan names is gone, or the row it edits.
 */
export function runSavePlan(plan: SavePlan, scope?: EditScope): void {
  assertReferencesExist(planReferences(plan))
  const ledger = useLedgerStore.getState()

  switch (plan.action) {
    case 'createEntry':
      createEntry(plan)
      return
    case 'createRule':
      ledger.createRule(plan.draft)
      return
    case 'createInstallment': {
      const created = usePlanningStore.getState().createInstallment(plan.draft)
      ledger.coverHorizon(lastInstallmentMonth(created.startMonth, created.totalInstallments))
      return
    }
    case 'updateInstallment': {
      const edited = usePlanningStore
        .getState()
        .updateInstallment(plan.installment.id, plan.changes)
      ledger.coverHorizon(lastInstallmentMonth(edited.startMonth, edited.totalInstallments))
      return
    }
    case 'createSavingsEntry':
      ledger.createSavingsEntry(plan.draft)
      return
    case 'updateSavingsEntry':
      ledger.updateSavingsEntry(plan.month, plan.id, plan.changes)
      return
    case 'updateEntry':
      if (Object.keys(plan.changes).length > 0) {
        updateEntry(plan, plan.month, plan.id)
      }
      // The changes move the entry to its new date's month first, which is
      // where the rule then starts.
      if (plan.toRule !== null) {
        ledger.convertToRule(plan.kind, plan.toRule.month, plan.id, plan.toRule.endMonth)
      }
      return
    case 'convertToEntry': {
      const entry = ledger.convertToEntry(plan.ruleId, plan.month)
      if (Object.keys(plan.changes).length > 0) {
        updateEntry(plan, plan.month, entry.id)
      }
      return
    }
    case 'editRule':
      editRule(plan, scope)
  }
}

/** The store's `createEntry`, with the kind narrowed so an income draft can carry no card. */
function createEntry(kinded: KindedDraft) {
  const ledger = useLedgerStore.getState()
  if (kinded.kind === 'expense') ledger.createEntry('expense', kinded.draft)
  else ledger.createEntry('income', kinded.draft)
}

/** The store's `updateEntry`, narrowed as in `createEntry`. */
function updateEntry(kinded: KindedChanges, month: Month, id: Uuid) {
  const ledger = useLedgerStore.getState()
  if (kinded.kind === 'expense') ledger.updateEntry('expense', month, id, kinded.changes)
  else ledger.updateEntry('income', month, id, kinded.changes)
}

function editRule(plan: Extract<SavePlan, { action: 'editRule' }>, scope: EditScope | undefined) {
  const ledger = useLedgerStore.getState()
  const { ruleId, month, edits, endMonth } = plan
  const rule = requireRule(ledger.recurrences, ruleId)
  // The month was skipped, or a split or a deletion left it to another rule or
  // to none. Moving this rule's end would run it over its own successor.
  if (!producesRowIn(rule, month)) throw new MonthOutsideRecurrenceError(month)
  // The same for a split after the month: the end chosen was for the whole rule.
  if (endMonth !== undefined && rule.endMonth !== plan.openedEnd) {
    throw new MonthOutsideRecurrenceError(endMonth ?? month)
  }

  if (edits === null || plan.scope === 'none') {
    if (endMonth !== undefined) ledger.setRuleEnd(ruleId, endMonth)
    return
  }

  if (plan.scope === 'ask' && scope === undefined) {
    throw new Error('A rule edit past its first month needs the scope answer')
  }

  if (scope === 'month') {
    const template = withEdits(effectiveTemplate(rule, month), edits)
    // The end first: it is the one an imported entry's link can refuse.
    if (endMonth !== undefined) ledger.setRuleEnd(ruleId, endMonth)
    ledger.setRuleException(ruleId, month, overrideFor(rule.template, template))
    return
  }

  // "<mês> em diante", or the whole rule at its first month. Over the rule's
  // own template: a one-month override is not copied into every later month.
  // The rule that covers the month after the edit is the last of the replacement.
  const replacement = ledger.editRuleFrom(ruleId, month, withEdits(rule.template, edits))
  const covering = replacement.at(-1)
  if (endMonth !== undefined && covering !== undefined) ledger.setRuleEnd(covering.id, endMonth)
}
