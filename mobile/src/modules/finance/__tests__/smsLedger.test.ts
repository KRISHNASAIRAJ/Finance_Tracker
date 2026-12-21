/**
 * The applied-message ledger: a message recovered after its review log was
 * lost (APK update / reinstall) must never be deducted a second time.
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
import { smsIdentity } from '../sms/smsIdentity';
import { parseCardSms } from '../sms/cardSms';

const AT = Date.parse('2026-12-17T08:00:00+05:30');
const BODY = 'Rs.500.00 spent on HDFC Bank Credit Card ending 1060 on 17-12-26 at SWIGGY.';
const CARD = {
  id: 'c1',
  name: 'HDFC Card',
  network: 'VISA' as const,
  endingWith: '1060',
  billingDay: 5,
  balance: 0,
  dueDate: '2026-12-25T00:00:00.000Z',
};

const raw = (id: string) => ({ id, sender: 'AX-HDFCBK-S', body: BODY, receivedAt: AT, source: 'sms' as const });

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
    smsCardHints: {},
  });
});

describe('SMS applied ledger', () => {
  it('blocks a recovered copy from being deducted twice', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('m1')], [], 'u1');
    // Confirmation-first: the capture waits, then the user applies it.
    const first = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'm1');
    useFinanceStore.getState().applySmsEntry(first!.id, undefined, 'u1');
    expect(useFinanceStore.getState().cards[0].balance).toBe(50000);
    const identity = smsIdentity(parseCardSms(raw('m1')));
    expect(useFinanceStore.getState().smsAppliedLedger).toContain(identity);

    // The review log is lost (update/reinstall) but the ledger survives.
    useFinanceStore.setState({ smsInbox: [] });
    useFinanceStore.getState().ingestCapturedSms([raw('m2')], [], 'u1');

    expect(useFinanceStore.getState().smsInbox).toHaveLength(0);
    expect(useFinanceStore.getState().cards[0].balance).toBe(50000);
  });

  it('without the ledger the same message is a new detection (control)', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('m1')], [], 'u1');
    const first = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'm1');
    useFinanceStore.getState().applySmsEntry(first!.id, undefined, 'u1');
    // A fresh install: review log, ledger AND transaction history not yet
    // restored (the cloud pull races the inbox scan).
    useFinanceStore.setState({ smsInbox: [], smsAppliedLedger: [], transactions: [] });
    useFinanceStore.getState().ingestCapturedSms([raw('m2')], [], 'u1');
    const second = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'm2');
    useFinanceStore.getState().applySmsEntry(second!.id, undefined, 'u1');

    expect(useFinanceStore.getState().smsInbox).toHaveLength(1);
    expect(useFinanceStore.getState().cards[0].balance).toBe(100000);
  });

  it('merges cloud identities once', () => {
    useFinanceStore.getState().mergeSmsLedger(['msg:a', 'msg:b', 'msg:a']);
    useFinanceStore.getState().mergeSmsLedger(['msg:b', 'msg:c']);
    expect(useFinanceStore.getState().smsAppliedLedger).toEqual(['msg:a', 'msg:b', 'msg:c']);
  });
});
