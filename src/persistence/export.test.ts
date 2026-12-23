import { describe, expect, it } from 'vitest'
import type { Month } from '@/domain/month'
import { systemCategories } from '@/domain/testing/fixtures'
import { buildSnapshot, SNAPSHOT_VERSION, toJson } from './export'

describe('persistence/export', () => {
  const catalogState = {
    categories: systemCategories(),
    creditCards: [],
  }

  const ledgerState = {
    incomes: {},
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    horizon: '2026-12' as Month,
  }

  const planningState = {
    installments: [],
    goals: [],
  }

  it('buildSnapshot constructs snapshot with the current version and an ISO timestamp', () => {
    const fixedNow = 1700000000000
    const snapshot = buildSnapshot({
      catalog: catalogState,
      ledger: ledgerState,
      planning: planningState,
      now: () => fixedNow,
    })

    expect(snapshot.version).toBe(SNAPSHOT_VERSION)
    expect(snapshot.exportedAt).toBe(new Date(fixedNow).toISOString())
    expect(snapshot.categories).toEqual(catalogState.categories)
    expect(snapshot.creditCards).toEqual(catalogState.creditCards)
    expect(snapshot.incomes).toEqual(ledgerState.incomes)
    expect(snapshot.expenses).toEqual(ledgerState.expenses)
    expect(snapshot.savingsEntries).toEqual(ledgerState.savingsEntries)
    expect(snapshot.recurrences).toEqual(ledgerState.recurrences)
    expect(snapshot.installments).toEqual(planningState.installments)
    expect(snapshot.goals).toEqual(planningState.goals)
    // The horizon travels in the backup, not in localStorage: a restore that
    // dropped it would silently change what every open rule expands into.
    expect(snapshot.horizon).toBe(ledgerState.horizon)
  })

  it('toJson serializes snapshot into pretty-printed JSON', () => {
    const snapshot = buildSnapshot({
      catalog: catalogState,
      ledger: ledgerState,
      planning: planningState,
      now: () => 1700000000000,
    })

    const json = toJson(snapshot)
    expect(json).toBe(JSON.stringify(snapshot, null, 2))
    expect(JSON.parse(json)).toEqual(snapshot)
  })
})
