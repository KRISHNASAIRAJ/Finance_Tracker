/**
 * Lent/borrowed cashback (percentage deductions on an entry).
 *
 * Rule under test: −5% / custom-% reduces the payable amount and records the
 * exact deducted paise as `cashback` on the entry — never part of the
 * amount/total, never in the receive log. The share message shows it under
 * TOTAL as "CASHBACK … (NOT INCLUDED IN TOTAL)".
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

import { enqueue } from '../../../services/syncQueue';
import {
  useFinanceStore,
  applyPercentDiscountPaise,
  receivableCashbackPaise,
  groupCashbackPaise,
  buildLentGroupShareMessage,
  type Receivable,
} from '../store';

const enqueueMock = enqueue as jest.Mock;

const rec = (over: Partial<Receivable> & { id: string }): Receivable => ({
  personName: 'Rahul',
  amount: 95000,
  paidAmount: 0,
  dueDate: '2026-12-20T00:00:00.000Z',
  type: 'lent',
  status: 'pending',
  ...over,
});

beforeEach(() => {
  enqueueMock.mockClear();
  useFinanceStore.setState({ receivables: [], receiveLog: [] });
});

describe('applyPercentDiscountPaise', () => {
  it('deducts 5% and returns the exact deducted paise', () => {
    expect(applyPercentDiscountPaise(100000, 5)).toEqual({
      amountPaise: 95000,
      deductedPaise: 5000,
    });
  });

  it('supports custom percentages including decimals', () => {
    expect(applyPercentDiscountPaise(100000, 7.5)).toEqual({
      amountPaise: 92500,
      deductedPaise: 7500,
    });
    expect(applyPercentDiscountPaise(200000, 12)).toEqual({
      amountPaise: 176000,
      deductedPaise: 24000,
    });
  });

  it('rounds the deduction to whole paise', () => {
    // 5% of ₹99.99 = 499.95p → 500p deducted.
    expect(applyPercentDiscountPaise(9999, 5)).toEqual({
      amountPaise: 9499,
      deductedPaise: 500,
    });
  });

  it('clamps percentage and base', () => {
    expect(applyPercentDiscountPaise(100000, 150).deductedPaise).toBe(100000);
    expect(applyPercentDiscountPaise(100000, -5).deductedPaise).toBe(0);
    expect(applyPercentDiscountPaise(-5000, 5)).toEqual({ amountPaise: 0, deductedPaise: 0 });
    expect(applyPercentDiscountPaise(100000, 0)).toEqual({ amountPaise: 100000, deductedPaise: 0 });
  });
});

describe('cashback totals', () => {
  it('reads cashback defensively and sums per person entries', () => {
    expect(receivableCashbackPaise({ cashback: 5000 })).toBe(5000);
    expect(receivableCashbackPaise({})).toBe(0);
    expect(receivableCashbackPaise({ cashback: -100 })).toBe(0);
    expect(
      groupCashbackPaise([rec({ id: 'a', cashback: 5000 }), rec({ id: 'b' }), rec({ id: 'c', cashback: 2500 })]),
    ).toBe(7500);
  });
});

describe('buildLentGroupShareMessage', () => {
  it('puts the CASHBACK line above TOTAL when cashback was deducted', () => {
    const text = buildLentGroupShareMessage([
      rec({ id: 'a', note: 'CARD', amount: 95000, cashback: 5000 }),
    ]);
    expect(text).toBe(
      'CARD -> 950 DECEMBER 20TH\n\nCASHBACK 50 (NOT INCLUDED IN TOTAL)\n\nTOTAL 950',
    );
  });

  it('sums cashback across entries and sorts oldest first', () => {
    const text = buildLentGroupShareMessage([
      rec({ id: 'b', note: 'B', amount: 190000, cashback: 10000, dueDate: '2027-01-05T00:00:00.000Z' }),
      rec({ id: 'a', note: 'A', amount: 95000, cashback: 5000, dueDate: '2026-12-20T00:00:00.000Z' }),
    ]);
    const lines = text.split('\n');
    expect(lines[0]).toContain('A ->');
    expect(lines[1]).toContain('B ->');
    expect(text).toContain('TOTAL 2,850');
    expect(text).toContain('CASHBACK 150 (NOT INCLUDED IN TOTAL)');
    // Cashback line comes before the total line.
    expect(text.indexOf('CASHBACK')).toBeLessThan(text.indexOf('TOTAL'));
  });

  it('keeps the legacy format when no cashback was deducted', () => {
    const text = buildLentGroupShareMessage([rec({ id: 'a', note: 'CARD', amount: 95000 })]);
    expect(text).toBe('CARD -> 950 DECEMBER 20TH\n\nTOTAL 950');
    expect(text).not.toContain('CASHBACK');
  });

  it('still renders advance-credit rows as before', () => {
    const text = buildLentGroupShareMessage([
      rec({ id: 'c', amount: 0, paidAmount: 50000, status: 'paid', note: 'Advance received (excess)' }),
    ]);
    expect(text).toContain('ADVANCE CREDIT -500');
    expect(text).toContain('TOTAL -500');
  });

  it('cashback never inflates the total', () => {
    const withCashback = buildLentGroupShareMessage([
      rec({ id: 'a', amount: 95000, cashback: 5000 }),
    ]);
    const without = buildLentGroupShareMessage([rec({ id: 'a', amount: 95000 })]);
    const totalLine = (t: string) => t.split('\n').find((l) => l.startsWith('TOTAL'));
    expect(totalLine(withCashback)).toBe(totalLine(without));
  });
});

describe('store integration', () => {
  it('stores cashback on add and syncs it in the receivables row', () => {
    useFinanceStore.getState().addReceivable(
      {
        personName: 'Rahul',
        amount: 95000,
        cashback: 5000,
        paidAmount: 0,
        note: 'CARD',
        dueDate: '2026-12-20T00:00:00.000Z',
        type: 'lent',
      },
      'u1',
    );

    const stored = useFinanceStore.getState().receivables;
    expect(stored).toHaveLength(1);
    expect(stored[0].cashback).toBe(5000);
    expect(stored[0].amount).toBe(95000);

    const create = enqueueMock.mock.calls.find(
      (c) => c[0] === 'receivables' && c[1] === 'create',
    );
    expect(create).toBeDefined();
    expect(create![2]).toMatchObject({ cashback: 5000, amount: 95000, user_id: 'u1' });
  });

  it('defaults cashback to 0 in the sync row when absent', () => {
    useFinanceStore.getState().addReceivable(
      {
        personName: 'Rahul',
        amount: 100000,
        paidAmount: 0,
        note: 'CARD',
        dueDate: '2026-12-20T00:00:00.000Z',
        type: 'lent',
      },
      'u1',
    );
    const create = enqueueMock.mock.calls.find(
      (c) => c[0] === 'receivables' && c[1] === 'create',
    );
    expect(create![2].cashback).toBe(0);
  });

  it('cashback is never written to the receive log on payment', () => {
    useFinanceStore.setState({
      receivables: [rec({ id: 'a', amount: 95000, cashback: 5000 })],
    });
    useFinanceStore.getState().markReceivablePayment('a', 95000, 'u1');

    const log = useFinanceStore.getState().receiveLog;
    expect(log).toHaveLength(1);
    expect(log[0].amount).toBe(95000);
    expect((log[0] as unknown as Record<string, unknown>).cashback).toBeUndefined();
    expect(JSON.stringify(log[0].breakdown)).not.toContain('cashback');
  });
});
