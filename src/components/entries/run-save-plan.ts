import { overrideFor, type SavePlan } from '@/domain/entry-form'
import { requireRule } from '@/domain/ledger'
import { useLedgerStore } from '@/stores/ledger-store'

/** The scope question's answer: "Só <mês>" or "<mês> em diante". */
export type EditScope = 'month' | 'onwards'

/**
 * Runs a save plan against the ledger store. `scope` is the scope question's
 * answer, and is read only by an `editRule` plan that asked it.
 *
 * Each step is one store action, so a save is as many writes as it has steps.
 * They run back to back in one event handler: nothing renders between them.
 */
export function runSavePlan(plan: SavePlan, scope?: EditScope): void {
  const ledger = useLedgerStore.getState()

  switch (plan.action) {
    case 'createEntry':
      ledger.createEntry(plan.kind, plan.draft)
      return
    case 'createRule':
      ledger.createRule(plan.draft)
      return
    case 'createSavingsEntry':
      ledger.createSavingsEntry(plan.draft)
      return
    case 'updateSavingsEntry':
      ledger.updateSavingsEntry(plan.month, plan.id, plan.changes)
      return
    case 'updateEntry':
      if (Object.keys(plan.changes).length > 0) {
        ledger.updateEntry(plan.kind, plan.month, plan.id, plan.changes)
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
        ledger.updateEntry(plan.kind, plan.month, entry.id, plan.changes)
      }
      return
    }
    case 'editRule':
      editRule(plan, scope)
  }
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
