import { describe, expect, it } from 'vitest'
import type { Cents } from './money'
import type { Month } from './month'
import {
  applyInstallmentChanges,
  editedStartMonth,
  installmentOccurrence,
  installmentsIn,
  installmentTotal,
  lastInstallmentMonth,
  rewritesPastMonths,
} from './installments'
import { makeInstallment } from './testing/fixtures'

const m = (value: string) => value as Month
const cents = (value: number) => value as Cents

describe('lastInstallmentMonth', () => {
  it('is the month the last instalment falls in', () => {
    expect(lastInstallmentMonth(m('2026-12'), 12)).toBe('2027-11')
    expect(lastInstallmentMonth(m('2026-12'), 2)).toBe('2027-01')
  })
})

describe('installmentTotal', () => {
  it('is every instalment at its amount', () => {
    expect(installmentTotal(cents(20000), 12)).toBe(240000)
  })
})

describe('installmentOccurrence', () => {
  const plan = makeInstallment({ startMonth: m('2026-11'), totalInstallments: 3, day: 31 })

  it('numbers the months the plan covers from 1', () => {
    expect(installmentOccurrence(plan, m('2026-11'))?.number).toBe(1)
    expect(installmentOccurrence(plan, m('2027-01'))?.number).toBe(3)
  })

  it('has none before the first month or after the last', () => {
    expect(installmentOccurrence(plan, m('2026-10'))).toBeNull()
    expect(installmentOccurrence(plan, m('2027-02'))).toBeNull()
  })

  it("clamps the day to a shorter month, as a rule's is", () => {
    expect(installmentOccurrence(plan, m('2026-11'))?.date).toBe('2026-11-30')
    expect(installmentOccurrence(plan, m('2026-12'))?.date).toBe('2026-12-31')
  })
})

describe('editedStartMonth', () => {
  const plan = makeInstallment({ startMonth: m('2026-10') })

  it('keeps the start when the occurrence stays in its month', () => {
    const occurrence = installmentOccurrence(plan, m('2026-12'))!
    expect(editedStartMonth(occurrence, m('2026-12'))).toBe('2026-10')
  })

  it('shifts the start by as many months as the occurrence moved', () => {
    const occurrence = installmentOccurrence(plan, m('2026-12'))!
    expect(editedStartMonth(occurrence, m('2027-02'))).toBe('2026-12')
    expect(editedStartMonth(occurrence, m('2026-11'))).toBe('2026-09')
  })
})

describe('installmentsIn', () => {
  it("lists only the plans with an instalment in the month, in the plans' order", () => {
    const a = makeInstallment({ id: 'a' as never, startMonth: m('2026-01'), totalInstallments: 2 })
    const b = makeInstallment({ id: 'b' as never, startMonth: m('2026-12'), totalInstallments: 6 })
    const c = makeInstallment({ id: 'c' as never, startMonth: m('2026-10'), totalInstallments: 4 })
    expect(installmentsIn([a, b, c], m('2026-12')).map((o) => o.installment.id)).toEqual(['b', 'c'])
  })
})

describe('rewritesPastMonths', () => {
  const current = m('2026-12')
  const started = makeInstallment({ startMonth: m('2026-10') })
  const upcoming = makeInstallment({ startMonth: m('2026-12') })

  it('is false when only the name, category, card or note change', () => {
    expect(
      rewritesPastMonths(
        started,
        { name: 'Phone', description: 'gift', cardId: 'x' as never },
        current,
      ),
    ).toBe(false)
  })

  it('is true when the schedule changes on a plan that already started', () => {
    expect(rewritesPastMonths(started, { amountPerInstallment: cents(1) }, current)).toBe(true)
    expect(rewritesPastMonths(started, { totalInstallments: 6 }, current)).toBe(true)
    expect(rewritesPastMonths(started, { day: 1 }, current)).toBe(true)
  })

  it('is false when the schedule changes on a plan with no month past', () => {
    expect(rewritesPastMonths(upcoming, { amountPerInstallment: cents(1) }, current)).toBe(false)
  })

  it('is true when the edit moves the first month into the past', () => {
    expect(rewritesPastMonths(upcoming, { startMonth: m('2026-11') }, current)).toBe(true)
  })

  it('ignores a key that holds the value the plan already has', () => {
    expect(rewritesPastMonths(started, { day: started.day }, current)).toBe(false)
  })
})

describe('applyInstallmentChanges', () => {
  it('ignores a required field the changes leave undefined', () => {
    const plan = makeInstallment()
    expect(applyInstallmentChanges(plan, { name: undefined })).toEqual(plan)
  })

  it('writes the changes over the plan, keeping its id', () => {
    const plan = makeInstallment({ description: 'gift' })
    expect(applyInstallmentChanges(plan, { name: 'Phone', totalInstallments: 6 })).toEqual({
      ...plan,
      name: 'Phone',
      totalInstallments: 6,
    })
  })

  it('leaves out a note the changes clear, rather than storing undefined', () => {
    const plan = makeInstallment({ description: 'gift' })
    const next = applyInstallmentChanges(plan, { description: undefined })
    expect('description' in next).toBe(false)
  })
})
