/**
 * applySmsSplit tests - tagging a spend to people: the source (card, bank or
 * wallet) takes the full charge, only my share is an expense, each person's
 * part is a lent entry.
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

import { useFinanceStore } from '../store';
import { evenSplit, resolveSplit } from '../sms/splitShares';

const AT = Date.parse('2026-12-21T05:00:00.000Z');
const SPEND = 'Rs.304.00 spent on your SBI Credit Card ending 4432 at OLIVE on 21/12/26.';

const raw = (id: string, body: string) => ({
  id,
  sender: 'AX-SBICRD-S',
  body,
  receivedAt: AT,
  source: 'sms' as const,
});

beforeEach(() => {
  useFinanceStore.setState({
    smsInbox: [],
    smsAppliedLedger: [],
    otpQuestions: [],
    receivables: [],
    transactions: [],
    accounts: [],
    wallets: [],
    cards: [
      {
        id: 'c1',
        name: 'SBI Card',
        network: 'VISA',
        endingWith: '4432',
        billingDay: 20,
        balance: 100000,
        dueDate: '2026-12-25T00:00:00.000Z',
      },
    ],
  });
});

describe('applySmsSplit', () => {
  it('charges the card fully, books only my share as an expense, lends the rest', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('s1', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's1',
      {
        title: 'Dinner for Apparao',
        amountPaise: 30400,
        shares: [{ person: 'Apparao', amountPaise: 20000 }],
        category: 'Food & Dining',
        cardId: 'c1',
      },
      'u1',
    );
    expect(result.ok).toBe(true);
    const s = useFinanceStore.getState();
    expect(s.cards[0].balance).toBe(100000 + 30400);
    expect(s.transactions).toHaveLength(1);
    expect(s.transactions[0].amount).toBe(10400);
    expect(s.transactions[0].category).toBe('Food & Dining');
    expect(s.transactions[0].notes).toBe('Dinner for Apparao');
    expect(s.receivables).toHaveLength(1);
    expect(s.receivables[0].amount).toBe(20000);
    expect(s.receivables[0].personName).toBe('Apparao');
    expect(s.receivables[0].note).toBe('Dinner for Apparao');
    expect(s.smsInbox.find((e) => e.id === 's1')?.status).toBe('applied');
  });

  it('splits one spend between several people, each with their own lent entry', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('s2', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's2',
      {
        title: 'Team lunch',
        amountPaise: 30400,
        shares: [
          { person: 'Apparao', amountPaise: 10000 },
          { person: 'Sita', amountPaise: 15000 },
        ],
        category: 'Food & Dining',
        cardId: 'c1',
      },
      'u1',
    );
    expect(result.ok).toBe(true);
    const s = useFinanceStore.getState();
    expect(s.transactions).toHaveLength(1);
    expect(s.transactions[0].amount).toBe(5400); // 304 - 100 - 150
    expect(s.receivables.map((r) => [r.personName, r.amount]).sort()).toEqual([
      ['Apparao', 10000],
      ['Sita', 15000],
    ]);
  });

  it('books no expense when the whole amount is theirs', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('s3', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's3',
      { title: 'Lunch', amountPaise: 30400, shares: [{ person: 'Apparao', amountPaise: 30400 }], cardId: 'c1' },
      'u1',
    );
    expect(result.ok).toBe(true);
    const s = useFinanceStore.getState();
    expect(s.transactions).toHaveLength(0);
    expect(s.receivables[0].amount).toBe(30400);
  });

  it('can take the money from a wallet instead of a card', () => {
    useFinanceStore.setState({ wallets: [{ id: 'w1', name: 'HP Pay', amount: 50000 }] as any });
    useFinanceStore.getState().ingestCapturedSms([raw('s4', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's4',
      { title: 'Fuel for Apparao', amountPaise: 30400, shares: [{ person: 'Apparao', amountPaise: 20000 }], walletId: 'w1' },
      'u1',
    );
    expect(result.ok).toBe(true);
    const s = useFinanceStore.getState();
    expect(s.wallets[0].amount).toBe(50000 - 30400);
    expect(s.cards[0].balance).toBe(100000);
    expect(s.transactions[0].amount).toBe(10400);
  });

  it('refuses shares that add up to more than the amount', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('s5', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's5',
      {
        title: 'Dinner',
        amountPaise: 30400,
        shares: [{ person: 'Apparao', amountPaise: 30000 }, { person: 'Sita', amountPaise: 1000 }],
        cardId: 'c1',
      },
      'u1',
    );
    expect(result.ok).toBe(false);
    expect(useFinanceStore.getState().smsInbox.find((e) => e.id === 's5')?.status).not.toBe('applied');
  });

  it('tops up an existing entry with a cashback, and undo restores it', () => {
    useFinanceStore.setState({
      receivables: [
        {
          id: 'r1',
          personName: 'Apparao',
          amount: 50000,
          paidAmount: 0,
          dueDate: '2027-01-20T00:00:00.000Z',
          note: 'Old dinner',
          type: 'lent',
          status: 'pending',
          cashback: 0,
        } as any,
      ],
    });
    useFinanceStore.getState().ingestCapturedSms([raw('s7', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsSplit(
      's7',
      {
        title: 'Dinner',
        amountPaise: 30400,
        shares: [{ person: 'Apparao', amountPaise: 20000, receivableId: 'r1', cashbackPaise: 500 }],
        cardId: 'c1',
      },
      'u1',
    );
    expect(result.ok).toBe(true);
    expect(useFinanceStore.getState().receivables[0].amount).toBe(70000);
    expect(useFinanceStore.getState().receivables[0].cashback).toBe(500);
    useFinanceStore.getState().undoSmsEntry('s7', 'u1');
    expect(useFinanceStore.getState().receivables[0].amount).toBe(50000);
    expect(useFinanceStore.getState().receivables[0].cashback).toBe(0);
  });

  it('undo reverses the card, the expense and every lent entry', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('s6', SPEND)], [], 'u1');
    useFinanceStore.getState().applySmsSplit(
      's6',
      {
        title: 'Dinner',
        amountPaise: 30400,
        shares: [{ person: 'Apparao', amountPaise: 10000 }, { person: 'Sita', amountPaise: 15000 }],
        category: 'Food & Dining',
        cardId: 'c1',
      },
      'u1',
    );
    useFinanceStore.getState().undoSmsEntry('s6', 'u1');
    const s = useFinanceStore.getState();
    expect(s.cards[0].balance).toBe(100000);
    expect(s.transactions).toHaveLength(0);
    expect(s.receivables).toHaveLength(0);
  });
});

describe('splitShares', () => {
  it('splits evenly, the odd paise on the first rows', () => {
    expect(evenSplit(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(evenSplit(30400, 2)).toEqual([15200, 15200]);
  });

  it('gives everything to the people while no amount is typed', () => {
    const r = resolveSplit(30400, [{ person: 'Apparao', amountInput: '' }]);
    expect(r.shares).toEqual([{ person: 'Apparao', amountPaise: 30400 }]);
    expect(r.mySharePaise).toBe(0);
  });

  it('uses the typed amounts once any is entered, and keeps my remainder', () => {
    const r = resolveSplit(30400, [
      { person: 'Apparao', amountInput: '100' },
      { person: 'Sita', amountInput: '' },
    ]);
    expect(r.shares).toEqual([{ person: 'Apparao', amountPaise: 10000 }]);
    expect(r.mySharePaise).toBe(20400);
    expect(r.over).toBe(false);
  });

  it('flags shares beyond the amount', () => {
    const r = resolveSplit(1000, [{ person: 'Apparao', amountInput: '50' }]);
    expect(r.over).toBe(true);
  });

  it('ignores rows without a person', () => {
    const r = resolveSplit(1000, [{ person: ' ', amountInput: '5' }]);
    expect(r.shares).toEqual([]);
    expect(r.mySharePaise).toBe(1000);
  });
});
