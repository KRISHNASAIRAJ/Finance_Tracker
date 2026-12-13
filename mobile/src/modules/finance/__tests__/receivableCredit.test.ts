/**
 * Advance-credit (negative balance) behaviour for lent/borrowed.
 *
 * Rule under test: receiving MORE than the outstanding balance stores the
 * excess as a negative balance for that person + type, and the next expense
 * added for the same person + type is automatically adjusted by that credit
 * (instead of the excess being dropped as "unapplied").
 */
jest.mock('../../../services/supabaseClient', () => {
  const chainable = (): any => {
    const fn: any = async () => ({ data: [], error: null });
    fn.then = (cb: any) => Promise.resolve({ data: [], error: null }).then(cb);
    fn.finally = (cb: any) => Promise.resolve({ data: [], error: null }).finally(cb);
    [
      'select', 'order', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'or',
      'ilike', 'like', 'match', 'insert', 'upsert', 'update', 'delete',
      'single', 'maybeSingle', 'limit', 'returns', 'textSearch', 'not', 'is',
    ].forEach((m) => { fn[m] = chainable; });
    return fn;
  };
  return {
    supabase: {
      auth: {
        getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
      },
      from: jest.fn(() => chainable()),
      channel: jest.fn(() => ({
        on: jest.fn(() => ({ subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })) })),
      })),
    },
  };
});

jest.mock('../../../services/syncQueue', () => ({
  enqueue: jest.fn(async () => {}),
  processSyncQueue: jest.fn(async () => {}),
  getQueueLength: jest.fn(() => 0),
}));

import {
  useFinanceStore,
  receivableOutstandingRaw,
  receivableCreditPaise,
  personAdvanceCreditPaise,
  personNetOutstandingPaise,
  planCreditConsumption,
  planGroupReceive,
  type Receivable,
} from '../store';

const rec = (over: Partial<Receivable> & { id: string }): Receivable => ({
  personName: 'Rahul',
  amount: 100000,
  paidAmount: 0,
  dueDate: '2026-12-20T00:00:00.000Z',
  type: 'lent',
  status: 'pending',
  ...over,
});

describe('advance credit — pure helpers', () => {
  it('raw outstanding goes negative when paid past the amount', () => {
    expect(receivableOutstandingRaw({ amount: 100000, paidAmount: 150000 })).toBe(-50000);
    expect(receivableCreditPaise({ amount: 100000, paidAmount: 150000 })).toBe(50000);
    expect(receivableCreditPaise({ amount: 100000, paidAmount: 40000 })).toBe(0);
  });

  it('person credit is case/space-insensitive and nets per type', () => {
    const rows = [
      rec({ id: 'a', personName: 'Rahul', amount: 100000, paidAmount: 150000 }),
      rec({ id: 'b', personName: ' rahul ', amount: 0, paidAmount: 20000, status: 'paid' }),
      rec({ id: 'c', personName: 'RAHUL', amount: 50000, paidAmount: 0, type: 'borrowed' }),
      rec({ id: 'd', personName: 'Amit', amount: 100000, paidAmount: 130000 }),
    ];
    expect(personAdvanceCreditPaise(rows, 'Rahul', 'lent')).toBe(70000);
    expect(personAdvanceCreditPaise(rows, 'Rahul', 'borrowed')).toBe(0);
    expect(personNetOutstandingPaise(rows, 'rahul', 'lent')).toBe(-70000);
  });

  it('planCreditConsumption consumes oldest credit first and deletes spent pure credit rows', () => {
    const rows = [
      rec({ id: 'old', amount: 0, paidAmount: 20000, status: 'paid', dueDate: '2026-12-01T00:00:00.000Z' }),
      rec({ id: 'new', amount: 0, paidAmount: 30000, status: 'paid', dueDate: '2026-12-10T00:00:00.000Z' }),
      rec({ id: 'real', amount: 100000, paidAmount: 140000, status: 'paid', dueDate: '2026-12-05T00:00:00.000Z' }),
    ];
    const plan = planCreditConsumption(rows, 'Rahul', 'lent', 45000);
    expect(plan.totalCredit).toBe(90000);
    expect(plan.applied).toBe(45000);
    expect(plan.steps).toEqual([
      { id: 'old', newPaidAmount: 0, deleteRow: true },
      { id: 'real', newPaidAmount: 115000, deleteRow: false },
    ]);
  });

  it('planGroupReceive applies oldest-first, deletes covered rows, keeps leftover as credit', () => {
    const rows = [
      rec({ id: 'later', amount: 50000, dueDate: '2026-12-25T00:00:00.000Z', note: 'CARD' }),
      rec({ id: 'earlier', amount: 100000, dueDate: '2026-12-20T00:00:00.000Z', note: 'RENT' }),
      rec({ id: 'partial', amount: 40000, paidAmount: 10000, status: 'partial', dueDate: '2026-12-28T00:00:00.000Z' }),
    ];
    const plan = planGroupReceive(rows, 160000);
    expect(plan.applied).toBe(160000);
    expect(plan.creditPaise).toBe(0);
    expect(plan.deletes).toEqual(['earlier', 'later']);
    expect(plan.updates).toEqual([{ id: 'partial', paidAmount: 20000 }]);
    expect(plan.breakdown.map((b) => b.applied)).toEqual([100000, 50000, 10000]);

    const excess = planGroupReceive(rows, 250000);
    expect(excess.applied).toBe(180000);
    expect(excess.creditPaise).toBe(70000);
    expect(excess.deletes).toEqual(['earlier', 'later', 'partial']);
  });
});

describe('advance credit — store flows', () => {
  beforeEach(() => {
    useFinanceStore.setState({ receivables: [], receiveLog: [] });
  });

  it('group receive beyond the outstanding stores the excess as a negative (credit) row', () => {
    useFinanceStore.setState({
      receivables: [
        rec({ id: 'a', amount: 100000, note: 'CARD' }),
        rec({ id: 'b', amount: 50000, note: 'FOOD', dueDate: '2026-12-22T00:00:00.000Z' }),
      ],
    });
    const result = useFinanceStore.getState().receiveForPerson('Rahul', 'lent', 200000, 'u1');
    expect(result.applied).toBe(150000);
    expect(result.creditPaise).toBe(50000);
    expect(result.remainingCredit).toBe(50000);

    const rows = useFinanceStore.getState().receivables;
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(0);
    expect(rows[0].paidAmount).toBe(50000);
    expect(rows[0].status).toBe('paid');
    expect(personNetOutstandingPaise(rows, 'Rahul', 'lent')).toBe(-50000);

    const log = useFinanceStore.getState().receiveLog[0];
    expect(log.amount).toBe(200000);
    expect(log.unapplied).toBe(50000);
    expect(log.breakdown).toHaveLength(2);
  });

  it('the next expense for the same person is auto-adjusted by the credit', () => {
    useFinanceStore.setState({
      receivables: [rec({ id: 'credit', amount: 0, paidAmount: 50000, status: 'paid', note: 'Advance received (excess)' })],
    });
    const result = useFinanceStore.getState().addReceivable(
      { personName: 'rahul', amount: 80000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'CARD', type: 'lent' },
      'u1',
    );
    expect(result.appliedCredit).toBe(50000);
    expect(result.remainingCredit).toBe(0);

    const rows = useFinanceStore.getState().receivables;
    // Pure credit row is spent and removed; only the adjusted expense remains.
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(80000);
    expect(rows[0].paidAmount).toBe(50000);
    expect(rows[0].status).toBe('partial');
    expect(personNetOutstandingPaise(rows, 'Rahul', 'lent')).toBe(30000);
  });

  it('an expense smaller than the credit stays fully covered and keeps the leftover credit', () => {
    useFinanceStore.setState({
      receivables: [rec({ id: 'credit', amount: 0, paidAmount: 50000, status: 'paid' })],
    });
    const result = useFinanceStore.getState().addReceivable(
      { personName: 'Rahul', amount: 40000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'FOOD', type: 'lent' },
      'u1',
    );
    expect(result.appliedCredit).toBe(40000);
    expect(result.remainingCredit).toBe(10000);

    const rows = useFinanceStore.getState().receivables;
    const expense = rows.find((r) => r.amount === 40000);
    expect(expense?.status).toBe('paid');
    expect(expense?.paidAmount).toBe(40000);
    const credit = rows.find((r) => r.amount === 0);
    expect(credit?.paidAmount).toBe(10000);
    expect(personNetOutstandingPaise(rows, 'Rahul', 'lent')).toBe(-10000);
  });

  it('single-entry overpayment becomes credit and offsets the next expense', () => {
    useFinanceStore.setState({ receivables: [rec({ id: 'a', amount: 100000 })] });
    useFinanceStore.getState().markReceivablePayment('a', 150000, 'u1');

    let rows = useFinanceStore.getState().receivables;
    expect(rows[0].paidAmount).toBe(150000);
    expect(personAdvanceCreditPaise(rows, 'Rahul', 'lent')).toBe(50000);

    useFinanceStore.getState().addReceivable(
      { personName: 'Rahul', amount: 80000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'CARD', type: 'lent' },
      'u1',
    );
    rows = useFinanceStore.getState().receivables;
    const original = rows.find((r) => r.id === 'a');
    // Credit consumed off the overpaid row: normalised back to exactly paid.
    expect(original?.paidAmount).toBe(100000);
    expect(personNetOutstandingPaise(rows, 'Rahul', 'lent')).toBe(30000);
    expect(personAdvanceCreditPaise(rows, 'Rahul', 'lent')).toBe(0);
  });

  it('credit never crosses type or person', () => {
    useFinanceStore.setState({
      receivables: [rec({ id: 'credit', amount: 0, paidAmount: 50000, status: 'paid' })],
    });
    const borrowed = useFinanceStore.getState().addReceivable(
      { personName: 'Rahul', amount: 80000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'CARD', type: 'borrowed' },
      'u1',
    );
    expect(borrowed.appliedCredit).toBe(0);
    const otherPerson = useFinanceStore.getState().addReceivable(
      { personName: 'Amit', amount: 80000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'CARD', type: 'lent' },
      'u1',
    );
    expect(otherPerson.appliedCredit).toBe(0);
    expect(personAdvanceCreditPaise(useFinanceStore.getState().receivables, 'Rahul', 'lent')).toBe(50000);
  });

  it('without credit a new expense is a plain pending entry', () => {
    const result = useFinanceStore.getState().addReceivable(
      { personName: 'Rahul', amount: 80000, paidAmount: 0, dueDate: '2027-01-05T00:00:00.000Z', note: 'CARD', type: 'lent' },
      'u1',
    );
    expect(result.appliedCredit).toBe(0);
    const rows = useFinanceStore.getState().receivables;
    expect(rows[0].paidAmount).toBe(0);
    expect(rows[0].status).toBe('pending');
  });

  it('repeat excess receives fold into the existing credit row instead of stacking rows', () => {
    useFinanceStore.setState({ receivables: [rec({ id: 'a', amount: 100000 })] });
    useFinanceStore.getState().receiveForPerson('Rahul', 'lent', 130000, 'u1');
    // Nothing outstanding now (only the ₹300 credit row) — receiving again
    // must grow that same credit, not create a second negative row.
    useFinanceStore.getState().receiveForPerson('Rahul', 'lent', 20000, 'u1');
    const rows = useFinanceStore.getState().receivables;
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(0);
    expect(rows[0].paidAmount).toBe(50000);
  });

  it('single-entry receives are written to that person receive log (with excess as credit)', () => {
    useFinanceStore.setState({
      receivables: [rec({ id: 'a', amount: 100000, paidAmount: 20000, status: 'partial', note: 'CARD' })],
    });
    useFinanceStore.getState().markReceivablePayment('a', 100000, 'u1');

    const log = useFinanceStore.getState().receiveLog;
    expect(log).toHaveLength(1);
    expect(log[0].personName).toBe('Rahul');
    expect(log[0].type).toBe('lent');
    expect(log[0].amount).toBe(100000);
    // ₹200 already paid of ₹1,000 → ₹800 outstanding; ₹200 of the ₹1,000
    // received is excess held as advance credit.
    expect(log[0].unapplied).toBe(20000);
    expect(log[0].breakdown).toEqual([
      { label: 'CARD', date: '2026-12-20T00:00:00.000Z', applied: 80000 },
    ]);
  });
});
