/**
 * HP Pay fuel SMS: held for fuel review (amount known, litres not), never
 * auto-applied to a card/account, and closed once the fuel fill is saved.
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

const AT = Date.parse('2026-12-17T08:00:00+05:30');
const CARD = {
  id: 'c1',
  name: 'HDFC Card',
  network: 'VISA' as const,
  endingWith: '1060',
  billingDay: 5,
  balance: 0,
  dueDate: '2026-12-25T00:00:00.000Z',
};

beforeEach(() => {
  useFinanceStore.setState({
    smsInbox: [],
    smsAppliedLedger: [],
    otpQuestions: [],
    transactions: [],
    cards: [CARD],
    accounts: [],
    receivables: [],
    wallets: [],
    smsKindHints: {},
    smsMerchantHints: {},
  });
});

describe('HP Pay fuel SMS', () => {
  it('is held for fuel review instead of charging the card', () => {
    useFinanceStore.getState().ingestCapturedSms(
      [
        {
          id: 'hp1',
          sender: 'AX-HDFCBK-S',
          body: 'Rs.454.00 spent on HDFC Bank Credit Card ending 1060 at HPCL KONDAPUR on 17-12-26.',
          receivedAt: AT,
          source: 'sms',
        },
      ],
      [],
      'u1',
    );

    const entry = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'hp1');
    expect(entry?.status).toBe('needs_review');
    expect(entry?.note).toBe('Fuel · review litres');
    expect(entry?.parsed.amountPaise).toBe(45400);
    // Nothing was charged: the fill form owns the money movement.
    expect(useFinanceStore.getState().cards[0].balance).toBe(0);
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
  });

  it('closes the review after the fuel fill is saved', () => {
    useFinanceStore.getState().ingestCapturedSms(
      [
        {
          id: 'hp2',
          sender: 'AX-HDFCBK-S',
          body: 'Rs.454.00 spent on HDFC Bank Credit Card ending 1060 at HPCL KONDAPUR on 17-12-26.',
          receivedAt: AT,
          source: 'sms',
        },
      ],
      [],
      'u1',
    );
    useFinanceStore.getState().markFuelSmsLogged('hp2', 'fill-1');

    const entry = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'hp2');
    expect(entry?.status).toBe('applied');
    expect(entry?.note).toBe('Logged as fuel fill');
    expect(entry?.applied?.fuelFillId).toBe('fill-1');
  });
});
