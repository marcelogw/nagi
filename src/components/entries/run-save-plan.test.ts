import { beforeEach, describe, expect, it } from 'vitest'
import { CardNotFoundError } from '@/domain/creditCards'
import type { CardId } from '@/domain/entities'
import { InstallmentNotFoundError } from '@/domain/installments'
import { makeExpense, makeInstallment } from '@/domain/testing/fixtures'
import { useCatalogStore } from '@/stores/catalog-store'
import { useLedgerStore } from '@/stores/ledger-store'
import { usePlanningStore } from '@/stores/planning-store'
import { runSavePlan } from './run-save-plan'

/** Another tab can delete what an open form is about to write to. */
describe('saving over what is gone', () => {
  beforeEach(() => {
    useLedgerStore.setState({ expenses: {} })
    useCatalogStore.setState({ creditCards: [] })
    usePlanningStore.setState({ installments: [] })
  })

  it('refuses a card that no longer exists, and stores nothing', () => {
    const draft = makeExpense({ cardId: 'gone' as CardId })
    expect(() => runSavePlan({ action: 'createEntry', kind: 'expense', draft })).toThrow(
      CardNotFoundError,
    )
    expect(useLedgerStore.getState().expenses).toEqual({})
  })

  it('refuses an edit of a plan that no longer exists, and leaves the horizon alone', () => {
    const { horizon } = useLedgerStore.getState()
    expect(() =>
      runSavePlan({
        action: 'updateInstallment',
        installment: makeInstallment(),
        changes: { totalInstallments: 120 },
      }),
    ).toThrow(InstallmentNotFoundError)
    expect(useLedgerStore.getState().horizon).toBe(horizon)
  })
})
