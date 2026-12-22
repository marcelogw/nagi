import {
  overrideFor,
  type KindedChanges,
  type KindedDraft,
  type SavePlan,
} from '@/domain/entry-form'
import { applyInstallmentChanges, lastInstallmentMonth } from '@/domain/installments'
import { CardNotFoundError } from '@/domain/creditCards'
import type { CardId } from '@/domain/entities'
import type { Month } from '@/domain/month'
import type { Uuid } from '@/domain/ids'
import { requireRule } from '@/domain/ledger'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'

/** The scope question's answer: "Só <mês>" or "<mês> em diante". */
export type EditScope = 'month' | 'onwards'

/** The card a plan would write, on whichever part of it carries one. */
function cardOf(plan: SavePlan): CardId | undefined {
  const written =
    'changes' in plan
      ? plan.changes
      : plan.action === 'editRule'
        ? plan.template
        : plan.action === 'createRule'
          ? plan.draft.template
          : plan.draft
  return written !== null && 'cardId' in written ? written.cardId : undefined
}

/** Another tab may have deleted the card since the form opened. */
function requireCard(id: CardId | undefined) {
  if (id === undefined) return
  const { creditCards } = useCatalogStore.getState()
  if (!creditCards.some((card) => card.id === id)) throw new CardNotFoundError(id)
}

/**
 * Runs a save plan against the ledger store. `scope` is the scope question's
 * answer, and is read only by an `editRule` plan that asked it.
 *
 * Each step is one store action, so a save is as many writes as it has steps.
 * They run back to back in one event handler: nothing renders between them.
 * Throws before the first write when the plan's card is gone.
 */
export function runSavePlan(plan: SavePlan, scope?: EditScope): void {
  requireCard(cardOf(plan))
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
      usePlanningStore.getState().updateInstallment(plan.installment.id, plan.changes)
      const edited = applyInstallmentChanges(plan.installment, plan.changes)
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
  const { ruleId, month, template, onwards, endMonth } = plan

  if (template === null || onwards === null || plan.scope === 'none') {
    if (endMonth !== undefined) ledger.setRuleEnd(ruleId, endMonth)
    return
  }

  if (plan.scope === 'ask' && scope === undefined) {
    throw new Error('A rule edit past its first month needs the scope answer')
  }

  if (scope === 'month') {
    const rule = requireRule(ledger.recurrences, ruleId)
    ledger.setRuleException(ruleId, month, overrideFor(rule.template, template))
    if (endMonth !== undefined) ledger.setRuleEnd(ruleId, endMonth)
    return
  }

  // "<mês> em diante", or the whole rule at its first month: the rule that
  // covers the month after the edit is the last of the replacement.
  const replacement = ledger.editRuleFrom(ruleId, month, onwards)
  const covering = replacement.at(-1)
  if (endMonth !== undefined && covering !== undefined) ledger.setRuleEnd(covering.id, endMonth)
}
