import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/domain/categories'
import { SYSTEM_CATEGORY_IDS } from '@/domain/entities'
import type { Timestamp } from '@/domain/date'
import type { CardId, CategoryId } from '@/domain/entities'
import {
  makeExpense,
  makeIncome,
  makeRecurrence,
  makeSavingsEntry,
  systemCategories,
} from '@/domain/testing/fixtures'
import type { Uuid } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import type { Month } from '@/domain/month'
import { CATALOG_STORAGE_KEY, useCatalogStore } from '@/stores/catalog-store'
import { LEDGER_STORAGE_KEY, useLedgerStore } from '@/stores/ledger-store'
import { PLANNING_STORAGE_KEY, usePlanningStore } from '@/stores/planning-store'
import { indexedDbAdapter } from './db'
import { buildSnapshot, SNAPSHOT_VERSION, toJson } from './export'
import { commitSnapshot, parseSnapshot, readSnapshot } from './import'

describe('persistence/import', () => {
  it('parseSnapshot parses valid JSON snapshot', () => {
    const validSnapshot = {
      version: SNAPSHOT_VERSION,
      exportedAt: '2026-08-05T12:00:00.000Z',
      categories: systemCategories(),
      creditCards: [],
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      installments: [],
      goals: [],
      horizon: '2026-12',
    }

    const result = parseSnapshot(JSON.stringify(validSnapshot))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.snapshot).toEqual(validSnapshot)
    }
  })

  it('parseSnapshot returns error for malformed JSON', () => {
    const result = parseSnapshot('{ invalid json')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain('Invalid JSON format')
    }
  })

  it('parseSnapshot returns error for non-object JSON values', () => {
    expect(parseSnapshot('123').ok).toBe(false)
    expect(parseSnapshot('null').ok).toBe(false)
    expect(parseSnapshot('"string"').ok).toBe(false)
    expect(parseSnapshot('[1, 2, 3]').ok).toBe(false)
  })

  it('parseSnapshot returns errors for missing or invalid top-level fields', () => {
    const validBase = {
      version: SNAPSHOT_VERSION,
      exportedAt: '2026-08-05T12:00:00.000Z',
      categories: [],
      creditCards: [],
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      installments: [],
      goals: [],
      horizon: '2026-12',
    }

    expect(parseSnapshot(JSON.stringify({ ...validBase, version: '1' })).ok).toBe(false)
    // A v1 backup used to pass shape validation and fall over at the
    // invariants instead — a dozen violations for one root cause.
    const stale = parseSnapshot(JSON.stringify({ ...validBase, version: 1 }))
    expect(stale.ok).toBe(false)
    if (!stale.ok) expect(stale.errors[0]).toContain('version 1 is not supported')
    if (!stale.ok) expect(stale.errors[0]).toContain('reads versions 2, 3, 4')
    expect(parseSnapshot(JSON.stringify({ ...validBase, version: 99 })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, horizon: 12 })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, exportedAt: 123 })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, categories: 'invalid' })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, creditCards: 'invalid' })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, incomes: 'invalid' })).ok).toBe(false)
    expect(
      parseSnapshot(JSON.stringify({ ...validBase, incomes: { '2026-08': 'not-an-array' } })).ok,
    ).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, expenses: 'invalid' })).ok).toBe(false)
    expect(
      parseSnapshot(JSON.stringify({ ...validBase, expenses: { '2026-08': 'not-an-array' } })).ok,
    ).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, savingsEntries: 'invalid' })).ok).toBe(
      false,
    )
    expect(
      parseSnapshot(JSON.stringify({ ...validBase, savingsEntries: { '2026-08': 'not-an-array' } }))
        .ok,
    ).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, recurrences: 'invalid' })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, installments: 'invalid' })).ok).toBe(false)
    expect(parseSnapshot(JSON.stringify({ ...validBase, goals: 'invalid' })).ok).toBe(false)
  })

  it('commitSnapshot rejects snapshot with domain invariant violations without mutating stores', () => {
    // Set up initial store state
    const initialCatalog = {
      categories: systemCategories(),
      creditCards: [],
    }
    const initialLedger = {
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: '2026-12' as Month,
    }
    const initialPlanning = {
      installments: [],
      goals: [],
    }

    useCatalogStore.setState(initialCatalog)
    useLedgerStore.setState(initialLedger)
    usePlanningStore.setState(initialPlanning)

    // Snapshot containing an expense with invalid categoryId 'non-existent'
    const invalidSnapshot = {
      version: SNAPSHOT_VERSION,
      exportedAt: '2026-08-05T12:00:00.000Z' as Timestamp,
      categories: systemCategories(),
      creditCards: [],
      incomes: {},
      expenses: {
        '2026-08': [makeExpense({ id: 'exp-1' as Uuid, categoryId: 'non-existent' as CategoryId })],
      },
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      installments: [],
      goals: [],
      horizon: '2026-12' as Month,
    }

    const result = commitSnapshot(invalidSnapshot, {
      setLedger: useLedgerStore.setState,
      setCatalog: useCatalogStore.setState,
      setPlanning: usePlanningStore.setState,
    })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors).toContain(
        'Expense exp-1: categoryId does not resolve to a category: non-existent',
      )
    }

    // Verify stores remain completely untouched. All three stores now carry
    // CRUD actions alongside their data, so a subset match against the plain
    // data fixtures, not a full equality check.
    expect(useLedgerStore.getState()).toMatchObject(initialLedger)
    expect(useCatalogStore.getState()).toMatchObject(initialCatalog)
    expect(usePlanningStore.getState()).toMatchObject(initialPlanning)
  })

  it('mandatory round-trip test: export -> wipe -> import -> deep-equal', async () => {
    // 1. Populate stores with non-trivial state (at least one entity of each type, including recurrence with exception)
    const initialCatalog = {
      categories: [
        ...systemCategories(),
        {
          id: 'cat-food' as CategoryId,
          type: 'expense' as const,
          customLabel: 'Food',
          // check-patterns-ignore-next-line: test fixture hex color
          color: '#ff0000',
          icon: 'utensils',
          isSystem: false,
          order: 3,
        },
      ],
      creditCards: [
        {
          id: 'card-1' as CardId,
          name: 'Main Card',
          // check-patterns-ignore-next-line: test fixture hex color
          color: '#0000ff',
          limit: 500000 as Cents,
          order: 0,
        },
      ],
    }

    const initialPlanning = {
      installments: [
        {
          id: 'inst-1' as Uuid,
          name: 'Laptop',
          cardId: 'card-1' as CardId,
          categoryId: SYSTEM_CATEGORY_IDS.expense,
          day: 1,
          totalInstallments: 12,
          amountPerInstallment: 30000 as Cents,
          startMonth: '2026-01' as Month,
        },
      ],
      goals: [
        {
          id: 'goal-1' as Uuid,
          name: 'Emergency Fund',
          icon: 'shield',
          // check-patterns-ignore-next-line: test fixture hex color
          color: '#00ff00',
          targetAmount: 1000000 as Cents,
          status: 'active' as const,
          createdAt: '2026-01-01T00:00:00.000Z' as Timestamp,
        },
      ],
    }

    const initialLedger = {
      incomes: { '2026-08': [makeIncome({ id: 'inc-1' as Uuid })] },
      expenses: {
        '2026-08': [makeExpense({ id: 'exp-1' as Uuid, categoryId: 'cat-food' as CategoryId })],
      },
      savingsEntries: {
        '2026-08': [makeSavingsEntry({ id: 'sav-1' as Uuid, goalId: 'goal-1' as Uuid })],
      },
      recurrences: [
        makeRecurrence({
          id: 'rec-1' as Uuid,
          template: {
            name: 'Sub',
            day: 1,
            amount: 1500 as Cents,
            categoryId: 'cat-food' as CategoryId,
          },
          exceptions: {
            ['2026-05' as Month]: { skip: true },
            ['2026-06' as Month]: { override: { amount: 2000 as Cents } },
          },
        }),
      ],
      horizon: '2027-06' as Month,
    }

    useCatalogStore.setState(initialCatalog)
    usePlanningStore.setState(initialPlanning)
    useLedgerStore.setState(initialLedger)

    // 2. buildSnapshot -> toJson -> JSON.parse -> parseSnapshot
    const snapshotBeforeWipe = buildSnapshot({
      ledger: useLedgerStore.getState(),
      catalog: useCatalogStore.getState(),
      planning: usePlanningStore.getState(),
      now: () => 1700000000000,
    })

    const jsonString = toJson(snapshotBeforeWipe)
    const rawParsed = JSON.parse(jsonString)
    const parseResult = parseSnapshot(JSON.stringify(rawParsed))

    expect(parseResult.ok).toBe(true)
    if (!parseResult.ok) return

    // 3. Wipe all data in IDB and reset store states to empty
    await indexedDbAdapter.wipe([LEDGER_STORAGE_KEY, CATALOG_STORAGE_KEY, PLANNING_STORAGE_KEY])
    useLedgerStore.setState({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      cardBills: {},
      recurrences: [],
      horizon: '2026-01' as Month,
    })
    useCatalogStore.setState({ categories: [], creditCards: [] })
    usePlanningStore.setState({ installments: [], goals: [] })

    // Verify stores are now empty
    expect(useLedgerStore.getState().recurrences).toHaveLength(0)
    expect(useCatalogStore.getState().categories).toHaveLength(0)
    expect(usePlanningStore.getState().goals).toHaveLength(0)

    // 4. commitSnapshot with the real store setState functions
    const commitResult = commitSnapshot(parseResult.snapshot, {
      setLedger: useLedgerStore.setState,
      setCatalog: useCatalogStore.setState,
      setPlanning: usePlanningStore.setState,
    })

    expect(commitResult.ok).toBe(true)

    // 5. Compare state of the 3 stores AFTER import against state BEFORE wipe — must be deeply equal.
    // All three stores now carry CRUD actions alongside their data, so a
    // subset match against the plain data fixtures, not a full equality check.
    expect(useCatalogStore.getState()).toMatchObject(initialCatalog)
    expect(usePlanningStore.getState()).toMatchObject(initialPlanning)
    expect(useLedgerStore.getState()).toMatchObject(initialLedger)
  })
})

describe('a v2 snapshot', () => {
  // The shape a v2 export wrote: a rule with no day, an expense with a kind.
  const v2 = () => {
    const { day: _day, ...template } = makeRecurrence().template
    return {
      version: 2,
      exportedAt: '2026-12-01T12:00:00.000Z',
      categories: systemCategories(),
      creditCards: [],
      incomes: {},
      expenses: { ['2026-08' as Month]: [{ ...makeExpense(), kind: 'variable' }] },
      savingsEntries: {},
      cardBills: {},
      recurrences: [{ ...makeRecurrence(), template }],
      installments: [],
      goals: [],
      horizon: '2026-12',
    }
  }

  it('is read and upgraded to the current version', () => {
    const result = parseSnapshot(JSON.stringify(v2()))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.snapshot.version).toBe(SNAPSHOT_VERSION)
    expect(result.snapshot.recurrences[0]?.template.day).toBe(1)
    expect(result.snapshot.expenses['2026-08' as Month]?.[0]).not.toHaveProperty('kind')
  })

  it('reports a malformed row as an error instead of throwing', () => {
    const broken = { ...v2(), expenses: { ['2026-08' as Month]: [null] } }

    const result = parseSnapshot(JSON.stringify(broken))

    expect(result.ok).toBe(false)
  })

  it('passes the invariants once upgraded', () => {
    const result = parseSnapshot(JSON.stringify(v2()))
    if (!result.ok) throw new Error('v2 snapshot refused')

    const committed = commitSnapshot(result.snapshot, {
      setLedger: () => {},
      setCatalog: () => {},
      setPlanning: () => {},
    })

    expect(committed).toEqual({ ok: true })
  })
})

describe('a v3 snapshot', () => {
  // The shape a v3 export wrote: an installment plan with no category and no day.
  const card = {
    id: 'nubank' as CardId,
    name: 'Nubank',
    color: 'oklch(0.62 0.10 250)',
    limit: null,
    order: 0,
  }
  const v3 = (installments: unknown[]) => ({
    version: 3,
    exportedAt: '2026-12-01T12:00:00.000Z',
    categories: systemCategories(),
    creditCards: [card],
    incomes: {},
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    installments,
    goals: [],
    horizon: '2026-12',
  })
  const plan = {
    id: 'p1' as Uuid,
    name: 'Sofa',
    cardId: card.id,
    totalInstallments: 10,
    amountPerInstallment: 5000 as Cents,
    startMonth: '2026-07' as Month,
  }

  it('is upgraded to the current version, each plan in the expense system category on the 1st', () => {
    const result = parseSnapshot(JSON.stringify(v3([plan])))

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.snapshot.version).toBe(SNAPSHOT_VERSION)
    expect(result.snapshot.installments).toEqual([
      { ...plan, categoryId: SYSTEM_CATEGORY_IDS.expense, day: 1 },
    ])
    expect(
      commitSnapshot(result.snapshot, {
        setLedger: () => {},
        setCatalog: () => {},
        setPlanning: () => {},
      }),
    ).toEqual({ ok: true })
  })

  it('refuses a malformed plan with errors instead of throwing', () => {
    const result = parseSnapshot(JSON.stringify(v3([null])))
    // The upgrade fills the hole; the invariants are what refuse it.
    if (!result.ok) throw new Error('v3 snapshot refused before the invariants')
    const committed = commitSnapshot(result.snapshot, {
      setLedger: () => {},
      setCatalog: () => {},
      setPlanning: () => {},
    })

    expect(committed.ok).toBe(false)
  })
})

describe('readSnapshot', () => {
  const valid = {
    version: SNAPSHOT_VERSION,
    exportedAt: '2026-12-22T11:14:00.000Z',
    categories: systemCategories(),
    creditCards: [],
    incomes: {},
    expenses: {},
    savingsEntries: {},
    cardBills: {},
    recurrences: [],
    installments: [],
    goals: [],
    horizon: '2026-12',
  }
  const reasonFor = (value: unknown) => {
    const result = readSnapshot(typeof value === 'string' ? value : JSON.stringify(value))
    return result.ok ? null : result.reason
  }

  it('accepts a file that holds every invariant', () => {
    expect(readSnapshot(JSON.stringify(valid))).toEqual({ ok: true, snapshot: valid })
  })

  it('calls anything that is not a snapshot unreadable', () => {
    expect(reasonFor('not json')).toBe('unreadable')
    expect(reasonFor([])).toBe('unreadable')
    expect(reasonFor({ name: 'something-else', version: '1.0.0' })).toBe('unreadable')
    // A date the confirmation could not show.
    expect(reasonFor({ ...valid, exportedAt: 'yesterday' })).toBe('unreadable')
  })

  it('names a version it cannot lift, older or newer', () => {
    expect(reasonFor({ ...valid, version: 1 })).toBe('unsupported-version')
    expect(reasonFor({ ...valid, version: SNAPSHOT_VERSION + 1 })).toBe('unsupported-version')
  })

  it("does not take another app's numbered file for a Nagi one", () => {
    expect(reasonFor({ version: 12, panels: [] })).toBe('unreadable')
  })

  it.each([
    ['an entry with no date', { expenses: { '2026-08': [{ ...makeExpense(), date: undefined }] } }],
    ['an entry filed under another month', { expenses: { '2026-09': [makeExpense()] } }],
    ['a name that is not text', { expenses: { '2026-08': [{ ...makeExpense(), name: {} }] } }],
    ['two rows with one id', { expenses: { '2026-08': [makeExpense(), makeExpense()] } }],
    ['an unknown recurrence kind', { recurrences: [{ ...makeRecurrence(), kind: 'other' }] }],
    [
      'a goal due in no month',
      { goals: [{ id: 'g', name: 'G', targetAmount: 1, status: 'active', deadline: 'dez/2026' }] },
    ],
  ])('refuses %s, which a screen could not draw', (_what, change) => {
    expect(reasonFor({ ...valid, ...change })).toBe('invalid')
  })

  it('refuses a broken invariant, and a row that is not an object, without throwing', () => {
    expect(reasonFor({ ...valid, categories: [] })).toBe('invalid')
    expect(reasonFor({ ...valid, expenses: { '2026-08': [null] } })).toBe('invalid')
    expect(reasonFor({ ...valid, recurrences: [{}] })).toBe('invalid')
  })
})

describe('card bills in a backup', () => {
  const month = '2026-08' as Month
  const cardId = 'nubank' as CardId
  const card = {
    id: cardId,
    name: 'Nubank',
    color: 'oklch(0.62 0.10 250)' as never,
    limit: null,
    order: 0,
  }
  const bill = { cardId, month, total: 90000 as never }

  const snapshot = (cardBills: unknown, version = SNAPSHOT_VERSION) =>
    JSON.stringify({
      ...buildSnapshot({
        ledger: {
          incomes: {},
          expenses: {},
          savingsEntries: {},
          recurrences: [],
          cardBills: {},
          horizon: '2026-12' as Month,
        },
        catalog: { categories: [...DEFAULT_CATEGORIES], creditCards: [card] },
        planning: { installments: [], goals: [] },
        now: () => 0,
      }),
      version,
      cardBills,
    })

  it('come back as they were saved', () => {
    const result = readSnapshot(snapshot({ [month]: [bill] }))

    expect(result.ok && result.snapshot.cardBills).toEqual({ [month]: [bill] })
  })

  it('are none in a version 4 file, which had no such field', () => {
    const result = readSnapshot(snapshot(undefined, 4))

    expect(result.ok && result.snapshot).toMatchObject({ version: SNAPSHOT_VERSION, cardBills: {} })
  })

  it.each([
    ['no field at all', undefined, 'unreadable'],
    ['a month that is not a list', { [month]: bill }, 'unreadable'],
    ['a card that does not exist', { [month]: [{ ...bill, cardId: 'gone' }] }, 'invalid'],
    ['no card', { [month]: [{ month, total: 1 }] }, 'invalid'],
    ['two totals for one card', { [month]: [bill, bill] }, 'invalid'],
    ['a negative total', { [month]: [{ ...bill, total: -1 }] }, 'invalid'],
    ['another month than the one it is filed under', { '2026-09': [bill] }, 'invalid'],
  ])('refuse %s', (_case, cardBills, reason) => {
    expect(readSnapshot(snapshot(cardBills))).toMatchObject({ ok: false, reason })
  })
})
