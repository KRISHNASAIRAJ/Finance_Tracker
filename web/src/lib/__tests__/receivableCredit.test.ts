/**
 * Advance-credit (negative balance) rules — web mirror of mobile.
 * Excess received is held as credit and auto-adjusts the next expense for
 * the same person + type.
 */
import { describe, expect, it } from 'vitest'
import {
  recvOutstanding,
  recvCreditPaise,
  personCreditPaise,
  netOutstandingPaise,
  planCreditConsumption,
} from '../receivableCredit'
import type { Receivable } from '../../types'

const rec = (over: Partial<Receivable> & { id: string }): Receivable => ({
  user_id: 'u1',
  person_name: 'Rahul',
  amount: 100000,
  due_date: '2026-12-20T00:00:00.000Z',
  type: 'lent',
  status: 'pending',
  paid_amount: 0,
  ...over,
})

describe('receivableCredit', () => {
  it('outstanding goes negative when paid past the amount', () => {
    expect(recvOutstanding({ amount: 100000, paid_amount: 150000 })).toBe(-50000)
    expect(recvCreditPaise({ amount: 100000, paid_amount: 150000 })).toBe(50000)
    expect(recvCreditPaise({ amount: 100000, paid_amount: 40000 })).toBe(0)
  })

  it('person credit is case-insensitive and scoped to person + type', () => {
    const rows = [
      rec({ id: 'a', amount: 100000, paid_amount: 150000 }),
      rec({ id: 'b', person_name: ' rahul ', amount: 0, paid_amount: 20000, status: 'paid' }),
      rec({ id: 'c', amount: 50000, type: 'borrowed' }),
      rec({ id: 'd', person_name: 'Amit', amount: 100000, paid_amount: 130000 }),
    ]
    expect(personCreditPaise(rows, 'RAHUL', 'lent')).toBe(70000)
    expect(personCreditPaise(rows, 'Rahul', 'borrowed')).toBe(0)
    expect(netOutstandingPaise(rows, 'lent')).toBe(100000 - 150000 - 20000 + 100000 - 130000)
  })

  it('consumption plan is oldest-first, capped, and deletes spent pure credit rows', () => {
    const rows = [
      rec({ id: 'new', amount: 0, paid_amount: 30000, status: 'paid', due_date: '2026-12-10T00:00:00.000Z' }),
      rec({ id: 'old', amount: 0, paid_amount: 20000, status: 'paid', due_date: '2026-12-01T00:00:00.000Z' }),
      rec({ id: 'real', amount: 100000, paid_amount: 140000, status: 'paid', due_date: '2026-12-05T00:00:00.000Z' }),
    ]
    const plan = planCreditConsumption(rows, 'Rahul', 'lent', 45000)
    expect(plan.totalCredit).toBe(90000)
    expect(plan.applied).toBe(45000)
    expect(plan.steps).toEqual([
      { id: 'old', newPaidAmount: 0, deleteRow: true },
      { id: 'real', newPaidAmount: 115000, deleteRow: false },
    ])
    // Wanted more than available credit caps at the credit total.
    expect(planCreditConsumption(rows, 'Rahul', 'lent', 999999).applied).toBe(90000)
    // Other type / person get nothing.
    expect(planCreditConsumption(rows, 'Rahul', 'borrowed', 45000).applied).toBe(0)
    expect(planCreditConsumption(rows, 'Amit', 'lent', 45000).applied).toBe(0)
  })
})
