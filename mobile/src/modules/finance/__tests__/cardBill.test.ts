/**
 * The credit card billing cycle — the due-date roll.
 *
 * Regression: the roll used `new Date(year, month, 31)`, which JavaScript
 * rolls over to the 3rd of March — a card with a 31st billing day skipped a
 * month. The roll is now clamped to the last day of the month.
 */
import { cardBillNumbers, effectiveBillAmount, nextCardDueDate, rolledCardDueDate } from '../store';

describe('cardBillNumbers', () => {
  it('derives the real payment from the outstanding (the reported bug)', () => {
    // Bill 31,004 · outstanding 30,004 → the user paid 1,000, even though
    // the stored paidAmount lagged at 2,525 and showed 28,479 left.
    expect(
      cardBillNumbers({ billAmount: 3100400, balance: 3000400, currentOutstanding: 3000400, paidAmount: 252500 }),
    ).toEqual({ bill: 3100400, paid: 100000, left: 3000400 });
  });

  it('shows the stored paid amount while the outstanding still covers the bill', () => {
    expect(
      cardBillNumbers({ billAmount: 1000000, balance: 1200000, currentOutstanding: 1200000, paidAmount: 100000 }),
    ).toEqual({ bill: 1000000, paid: 100000, left: 900000 });
  });

  it('reports a fully paid statement as zero left', () => {
    expect(
      cardBillNumbers({ billAmount: 1000000, balance: 0, currentOutstanding: 0, paidAmount: 0 }),
    ).toEqual({ bill: 1000000, paid: 1000000, left: 0 });
  });

  it('falls back to the outstanding when there is no statement yet', () => {
    expect(
      cardBillNumbers({ billAmount: 0, balance: 75000, currentOutstanding: 0, paidAmount: 0 }),
    ).toEqual({ bill: 75000, paid: 0, left: 75000 });
  });
});

describe('effectiveBillAmount', () => {
  it('uses a real statement when one exists', () => {
    expect(effectiveBillAmount({ billAmount: 500000, balance: 900000, currentOutstanding: 100000 })).toBe(500000);
  });

  it('falls back when Supabase sends bill_amount = 0', () => {
    expect(effectiveBillAmount({ billAmount: 0, balance: 900000, currentOutstanding: 120000 })).toBe(120000);
    expect(effectiveBillAmount({ billAmount: 0, balance: 900000, currentOutstanding: 0 })).toBe(900000);
  });
});

describe('rolledCardDueDate', () => {
  const now = new Date('2026-12-15T09:30:00');
  const pastDue = new Date(2026, 11, 10).toISOString(); // 10 Dec, billing day 10
  const base = {
    dueDate: pastDue,
    billingDay: 10,
    billAmount: 0,
    balance: 0,
    currentOutstanding: 0,
    paidAmount: 0,
  };

  it('rolls a settled card to the next occurrence of the billing day', () => {
    const next = rolledCardDueDate(base, now);
    const date = new Date(next!);
    expect(date.getFullYear()).toBe(2027);
    expect(date.getMonth()).toBe(0); // January
    expect(date.getDate()).toBe(10);
  });

  it('leaves a card with an unpaid bill on its due date', () => {
    expect(rolledCardDueDate({ ...base, billAmount: 500000, balance: 500000 }, now)).toBeNull();
  });

  it('rolls once the statement is fully paid', () => {
    expect(rolledCardDueDate({ ...base, billAmount: 500000, paidAmount: 500000 }, now)).not.toBeNull();
  });

  it('leaves a future due date alone', () => {
    const future = new Date(2026, 11, 20).toISOString();
    expect(rolledCardDueDate({ ...base, dueDate: future }, now)).toBeNull();
  });
});

describe('nextCardDueDate', () => {
  it('rolls to the next occurrence of the billing day', () => {
    const due = nextCardDueDate(20, new Date('2026-11-10T09:30:00'));
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(10); // November
    expect(due.getDate()).toBe(20);
    expect(due.getHours()).toBe(0);
  });

  it('rolls to the next month when the billing day already passed', () => {
    const due = nextCardDueDate(5, new Date('2026-11-10T09:30:00'));
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(11); // December
    expect(due.getDate()).toBe(5);
  });

  it('rolls to the next month when the billing day is today', () => {
    const due = nextCardDueDate(10, new Date('2026-11-10T00:00:00'));
    expect(due.getMonth()).toBe(11);
    expect(due.getDate()).toBe(10);
  });

  it('clamps a 31st billing day to the last day of a short month', () => {
    // The 31st of January has passed → February has no 31st, so it is the
    // 28th (never the 3rd of March).
    const due = nextCardDueDate(31, new Date('2027-01-31T12:00:00'));
    expect(due.getFullYear()).toBe(2027);
    expect(due.getMonth()).toBe(1); // February
    expect(due.getDate()).toBe(28);
  });

  it('keeps a 31st billing day in a month that has one', () => {
    const due = nextCardDueDate(31, new Date('2026-12-05T09:30:00'));
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(11); // December
    expect(due.getDate()).toBe(31);
  });

  it('clamps a 31st billing day to the last day of a 30 day month', () => {
    const due = nextCardDueDate(31, new Date('2026-11-05T09:30:00'));
    expect(due.getMonth()).toBe(10); // November
    expect(due.getDate()).toBe(30);
  });
});
