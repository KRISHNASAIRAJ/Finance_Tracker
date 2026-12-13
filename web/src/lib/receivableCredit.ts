/**
 * Advance credit (negative balance) for lent/borrowed — web mirror of the
 * mobile rules in mobile/src/modules/finance/store.ts.
 *
 * Receiving more than the outstanding balance stores the excess as a
 * negative outstanding (paid_amount > amount; a pure credit row has
 * amount 0). Adding a new lent/borrowed expense for the same person + type
 * consumes that credit automatically. Credits never cross type or person.
 */
import type { Receivable } from '../types'

/** Signed outstanding (paise): positive = still owed, negative = advance credit. */
export function recvOutstanding(r: Pick<Receivable, 'amount' | 'paid_amount'>): number {
  return (r.amount || 0) - (r.paid_amount ?? 0)
}

/** Advance credit carried by one row (paise received beyond its amount). */
export function recvCreditPaise(r: Pick<Receivable, 'amount' | 'paid_amount'>): number {
  return Math.max(0, -recvOutstanding(r))
}

export function receivablePersonKey(personName: string): string {
  return (personName || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Total advance credit (paise) available for a person + type. */
export function personCreditPaise(
  items: readonly Receivable[],
  personName: string,
  type: Receivable['type'],
): number {
  const key = receivablePersonKey(personName)
  return items
    .filter((r) => r.type === type && receivablePersonKey(r.person_name) === key)
    .reduce((s, r) => s + recvCreditPaise(r), 0)
}

/**
 * Net signed outstanding (paise) for one type across ALL rows — paid rows
 * contribute 0 and credit rows contribute their negative, so totals net the
 * advance credit correctly.
 */
export function netOutstandingPaise(
  items: readonly Receivable[],
  type: Receivable['type'],
): number {
  return items.filter((r) => r.type === type).reduce((s, r) => s + recvOutstanding(r), 0)
}

export interface CreditConsumptionStep {
  id: string
  newPaidAmount: number
  /** A pure credit row (amount 0) fully consumed is removed, not left at ₹0. */
  deleteRow: boolean
}

export interface CreditConsumptionPlan {
  applied: number
  totalCredit: number
  steps: CreditConsumptionStep[]
}

/** Plan consuming advance credit against a new expense, oldest credit first. */
export function planCreditConsumption(
  items: readonly Receivable[],
  personName: string,
  type: Receivable['type'],
  wantedPaise: number,
): CreditConsumptionPlan {
  const key = receivablePersonKey(personName)
  const carriers = items
    .filter(
      (r) =>
        r.type === type &&
        receivablePersonKey(r.person_name) === key &&
        recvCreditPaise(r) > 0,
    )
    .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
  const totalCredit = carriers.reduce((s, r) => s + recvCreditPaise(r), 0)
  let remaining = Math.min(Math.max(0, Math.round(wantedPaise || 0)), totalCredit)
  const appliedTotal = remaining
  const steps: CreditConsumptionStep[] = []
  for (const row of carriers) {
    if (remaining <= 0) break
    const take = Math.min(recvCreditPaise(row), remaining)
    const newPaidAmount = (row.paid_amount ?? 0) - take
    steps.push({
      id: row.id,
      newPaidAmount,
      deleteRow: (row.amount || 0) === 0 && newPaidAmount <= 0,
    })
    remaining -= take
  }
  return { applied: appliedTotal, totalCredit, steps }
}
