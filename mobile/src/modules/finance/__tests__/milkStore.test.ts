/**
 * Sid's Farm delivery notifications: a ₹66 milk expense from PhonePe, or a
 * link to the real payment alert when one arrived around the same time.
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

const AT = Date.parse('2026-12-17T06:27:00+05:30');
const MILK_BODY =
  "Sid's Farm milk order: Order Delivered Your Order for 17-12-2026 has been delivered.";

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
    cards: [],
    accounts: [],
    receivables: [],
    wallets: [{ id: 'phonepe', name: 'PhonePe', amount: 100000 }],
    smsKindHints: {},
    smsMerchantHints: {},
  });
});

describe("Sid's Farm milk delivery", () => {
  it('logs a ₹66 milk expense and deducts it from PhonePe (undoable)', () => {
    useFinanceStore.getState().ingestCapturedSms(
      [{ id: 'sf1', sender: "Sid's Farm", body: MILK_BODY, receivedAt: AT, source: 'notification' }],
      [],
      'u1',
    );
    // Confirmation-first: the delivery waits, then the user confirms it.
    useFinanceStore.getState().applyMilkDelivery(
      useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sf1')!.id,
      'u1',
    );

    const tx = useFinanceStore.getState().transactions[0];
    expect(tx).toMatchObject({
      type: 'expense',
      amount: 6600,
      category: 'Grocery',
      notes: "Milk · Sid's Farm",
      paymentMode: 'upi',
    });
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'phonepe')?.amount).toBe(100000 - 6600);
    const entry = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sf1');
    expect(entry?.status).toBe('applied');

    useFinanceStore.getState().undoSmsEntry(entry!.id, 'u1');
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'phonepe')?.amount).toBe(100000);
    expect(useFinanceStore.getState().transactions.find((t) => t.id === tx.id)).toBeUndefined();
  });

  it('links the real card payment for the same amount instead of double counting', () => {
    useFinanceStore.setState({ cards: [CARD] });
    useFinanceStore.getState().ingestCapturedSms(
      [
        {
          id: 'pay1',
          sender: 'AX-HDFCBK-S',
          body: 'Rs.66.00 spent on HDFC Bank Credit Card ending 1060 on 17-12-26.',
          receivedAt: AT - 60_000,
          source: 'sms',
        },
        { id: 'sf1', sender: "Sid's Farm", body: MILK_BODY, receivedAt: AT, source: 'notification' },
      ],
      [],
      'u1',
    );

    // One money movement only: the card alert, relabelled as milk.
    useFinanceStore.getState().applyMilkDelivery(
      useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sf1')!.id,
      'u1',
    );
    const txns = useFinanceStore.getState().transactions;
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ amount: 6600, notes: "Milk · Sid's Farm" });
    expect(useFinanceStore.getState().cards[0].balance).toBe(6600);
    // The milk row never takes the wallet deduction when a payment exists.
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'phonepe')?.amount).toBe(100000);
    const milk = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sf1');
    expect(milk?.status).toBe('applied');
    expect(milk?.note).toContain('Linked');
  });

  it('still logs the milk expense when the payment alert cannot be applied', () => {
    useFinanceStore.getState().ingestCapturedSms(
      [
        {
          id: 'pay1',
          sender: 'AX-HDFCBK-S',
          body: 'Rs.66.00 spent on HDFC Bank Credit Card ending 9999 on 17-12-26.',
          receivedAt: AT - 60_000,
          source: 'sms',
        },
        { id: 'sf1', sender: "Sid's Farm", body: MILK_BODY, receivedAt: AT, source: 'notification' },
      ],
      [],
      'u1',
    );
    useFinanceStore.getState().applyMilkDelivery(
      useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sf1')!.id,
      'u1',
    );

    const txns = useFinanceStore.getState().transactions;
    expect(txns).toHaveLength(1);
    expect(txns[0]).toMatchObject({ notes: "Milk · Sid's Farm", amount: 6600 });
    expect(useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'pay1')?.status).toBe('needs_review');
  });
});
