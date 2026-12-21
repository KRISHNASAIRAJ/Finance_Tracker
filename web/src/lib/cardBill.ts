/**
 * cardBill — the credit card billing cycle helpers (shared by the pages).
 *
 * The due-date roll lives here so the web and the mobile app agree: paying a
 * bill moves the due date to the next occurrence of the billing day.
 */

/** The card fields the bill maths needs (structural, so no type import). */
export interface BillCard {
  due_date: string
  billing_day: number
  balance?: number | null
  bill_amount?: number | null
  current_outstanding?: number | null
  paid_amount?: number | null
}

/**
 * Effective bill total for a card. Supabase stores `bill_amount = 0` when no
 * statement has been generated yet, so `bill_amount ?? balance` wrongly shows
 * ₹0 LEFT. Prefer a real bill, then the outstanding amount, then the balance.
 */
export function effectiveBillAmount(
  card: Pick<BillCard, 'bill_amount' | 'balance' | 'current_outstanding'>
): number {
  if ((card.bill_amount ?? 0) > 0) return card.bill_amount as number
  if ((card.current_outstanding ?? 0) > 0) return card.current_outstanding as number
  return card.balance ?? 0
}

/**
 * A card whose statement is settled (nothing left to pay) must not keep a due
 * date in the past: it rolls to the next occurrence of the billing day. Returns
 * the new ISO date, or null when the card is not past due or still owes money.
 */
export function rolledCardDueDate(card: BillCard, now: Date = new Date()): string | null {
  const due = new Date(card.due_date)
  if (Number.isNaN(due.getTime())) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime()
  if (dueDay >= today) return null
  const billLeft = Math.max(0, effectiveBillAmount(card) - (card.paid_amount ?? 0))
  if (billLeft > 0) return null
  return nextCardDueDate(card.billing_day, now).toISOString()
}

/**
 * The next due date of a card: the next occurrence of the billing day that is
 * strictly after today. A billing day of 31 is clamped to the last day of a
 * short month (31 Jan → 28 Feb, never 3 March).
 */
export function nextCardDueDate(billingDay: number, now: Date = new Date()): Date {
  const day = Math.min(Math.max(Math.round(billingDay) || 1, 1), 31)
  const candidate = (year: number, month: number): Date => {
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate()
    const due = new Date(year, month, Math.min(day, lastDayOfMonth))
    due.setHours(0, 0, 0, 0)
    return due
  }
  let year = now.getFullYear()
  let month = now.getMonth()
  let due = candidate(year, month)
  if (due.getTime() <= now.getTime()) {
    month += 1
    if (month > 11) {
      month = 0
      year += 1
    }
    due = candidate(year, month)
  }
  return due
}
