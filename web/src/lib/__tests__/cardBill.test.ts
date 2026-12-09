/**
 * Credit card bill payment — the due-date roll.
 *
 * Regression: the web "Pay bill" only wrote `paid_amount` and
 * `current_outstanding`, so the card kept its old (past) due date and its old
 * bill amount. The mobile app then pulled that state and kept showing the
 * bill as due.
 */
import { describe, it, expect } from 'vitest'
import { effectiveBillAmount, nextCardDueDate, rolledCardDueDate } from '../cardBill'

describe('effectiveBillAmount', () => {
  it('prefers a real bill, then outstanding, then balance', () => {
    expect(effectiveBillAmount({ bill_amount: 500000, balance: 900000, current_outstanding: 100000 })).toBe(500000)
    expect(effectiveBillAmount({ bill_amount: 0, balance: 900000, current_outstanding: 120000 })).toBe(120000)
    expect(effectiveBillAmount({ bill_amount: 0, balance: 900000, current_outstanding: 0 })).toBe(900000)
  })
})

describe('rolledCardDueDate', () => {
  const now = new Date('2026-12-15T09:30:00')
  const base = {
    due_date: new Date(2026, 11, 10).toISOString(), // 10 Dec, billing day 10
    billing_day: 10,
    bill_amount: 0,
    balance: 0,
    current_outstanding: 0,
    paid_amount: 0,
  }

  it('rolls a settled card to the next occurrence of the billing day', () => {
    const next = rolledCardDueDate(base, now)
    const date = new Date(next!)
    expect(date.getFullYear()).toBe(2027)
    expect(date.getMonth()).toBe(0) // January
    expect(date.getDate()).toBe(10)
  })

  it('leaves a card with an unpaid bill on its due date', () => {
    expect(rolledCardDueDate({ ...base, bill_amount: 500000 }, now)).toBeNull()
  })

  it('rolls once the statement is fully paid', () => {
    expect(rolledCardDueDate({ ...base, bill_amount: 500000, paid_amount: 500000 }, now)).not.toBeNull()
  })

  it('leaves a future due date alone', () => {
    const future = new Date(2026, 11, 20).toISOString()
    expect(rolledCardDueDate({ ...base, due_date: future }, now)).toBeNull()
  })
})

describe('nextCardDueDate', () => {
  it('rolls to the next occurrence of the billing day', () => {
    // Paying on the 10th → the next 20th is still ahead.
    const due = nextCardDueDate(20, new Date('2026-11-10T09:30:00'))
    expect(due.getFullYear()).toBe(2026)
    expect(due.getMonth()).toBe(10) // November
    expect(due.getDate()).toBe(20)
    expect(due.getHours()).toBe(0)
  })

  it('rolls to the next month when the billing day already passed', () => {
    const due = nextCardDueDate(5, new Date('2026-11-10T09:30:00'))
    expect(due.getFullYear()).toBe(2026)
    expect(due.getMonth()).toBe(11) // December
    expect(due.getDate()).toBe(5)
  })

  it('rolls to the next month when the billing day is today', () => {
    const due = nextCardDueDate(10, new Date('2026-11-10T00:00:00'))
    expect(due.getMonth()).toBe(11)
    expect(due.getDate()).toBe(10)
  })

  it('clamps a 31st billing day to the last day of a short month', () => {
    // The 31st of January has passed → February has no 31st, so it is the 28th
    // (never the 3rd of March).
    const due = nextCardDueDate(31, new Date('2027-01-31T12:00:00'))
    expect(due.getFullYear()).toBe(2027)
    expect(due.getMonth()).toBe(1) // February
    expect(due.getDate()).toBe(28)
  })

  it('keeps a 31st billing day in a month that has one', () => {
    const due = nextCardDueDate(31, new Date('2026-12-05T09:30:00'))
    expect(due.getFullYear()).toBe(2026)
    expect(due.getMonth()).toBe(11) // December
    expect(due.getDate()).toBe(31)
  })

  it('clamps a 31st billing day to the last day of a 30 day month', () => {
    const due = nextCardDueDate(31, new Date('2026-11-05T09:30:00'))
    expect(due.getMonth()).toBe(10) // November
    expect(due.getDate()).toBe(30)
  })
})
