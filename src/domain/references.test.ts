import { describe, expect, it } from 'vitest'
import type { CardId, CategoryId } from './entities'
import type { Month } from './month'
import { addedReferences, ledgerReferences, referencesOf } from './references'
import { makeExpense, makeIncome, makeRecurrence, makeSavingsEntry } from './testing/fixtures'
import type { Uuid } from './ids'

const MONTH = '2026-08' as Month
const card = (id: string) => id as CardId
const category = (id: string) => id as CategoryId

describe('ledgerReferences', () => {
  it('lists what every entry, template and override names, each with its type', () => {
    const base = makeRecurrence()
    const references = ledgerReferences({
      incomes: { [MONTH]: [makeIncome({ categoryId: category('salary') })] },
      expenses: { [MONTH]: [makeExpense({ categoryId: category('food'), cardId: card('a') })] },
      savingsEntries: {
        [MONTH]: [makeSavingsEntry({ categoryId: category('fund'), goalId: 'trip' as Uuid })],
      },
      cardBills: {},
      recurrences: [
        {
          ...base,
          template: { ...base.template, categoryId: category('home'), cardId: card('b') },
          exceptions: {
            ['2026-03' as Month]: { override: { cardId: card('c') } },
            ['2026-04' as Month]: { override: { cardId: null } },
            ['2026-05' as Month]: { skip: true },
          },
        },
      ],
    })
    expect(references).toEqual([
      { to: 'category', id: 'salary', type: 'income' },
      { to: 'category', id: 'food', type: 'expense' },
      { to: 'card', id: 'a' },
      { to: 'category', id: 'fund', type: 'savings' },
      { to: 'goal', id: 'trip' },
      { to: 'category', id: 'home', type: 'expense' },
      { to: 'card', id: 'b' },
      { to: 'card', id: 'c' },
    ])
  })
})

describe('addedReferences', () => {
  it('leaves out what was already named, telling a card from a category and types apart', () => {
    const current = referencesOf({ categoryId: category('x') }, 'expense')
    expect(
      addedReferences(current, referencesOf({ categoryId: category('x') }, 'expense')),
    ).toEqual([])
    expect(
      addedReferences(current, referencesOf({ categoryId: category('x') }, 'income')),
    ).toHaveLength(1)
    expect(addedReferences(current, referencesOf({ cardId: card('x') }, 'expense'))).toHaveLength(1)
  })
})

describe('a card bill', () => {
  it('names its card', () => {
    const references = ledgerReferences({
      incomes: {},
      expenses: {},
      savingsEntries: {},
      recurrences: [],
      cardBills: { [MONTH]: [{ cardId: card('a'), month: MONTH, total: 100 as never }] },
    })

    expect(references).toEqual([{ to: 'card', id: 'a' }])
  })
})
