/**
 * Captured-SMS ingestion: bill reminders never auto-apply or duplicate, the
 * inbox cap never drops un-reviewed entries, and payee renames are learned.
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

import { smsCloudRow, useFinanceStore } from '../store';
import type { SmsInboxEntry } from '../store';

const AT = Date.parse('2026-12-15T03:40:00.000Z');
const BILL =
  'POP UPI ⚠️ Reminder: Your SBI credit card bill payment for XXXX-4432 is due TODAY ⚠️ Due amount: ₹30110 Pay on time to avoid late charges. 😊 Reply STOP to unsubscribe';
const SPEND =
  'Rs.20.00 spent on your SBI Credit Card ending 4432 at abc@ybl on 15/12/26.';

const raw = (id: string, body: string, at = AT, sender = 'com.whatsapp') => ({
  id,
  sender,
  body,
  receivedAt: at,
  source: 'notification' as const,
});

/** A resolved inbox row, only what the cap logic reads. */
const resolved = (id: string): SmsInboxEntry => ({
  id,
  fingerprint: id,
  status: 'applied',
  createdAt: '2026-01-01T00:00:00.000Z',
  parsed: {
    id,
    source: 'sms',
    sender: 'X',
    receivedAt: 0,
    issuer: null,
    bankKey: null,
    cardLast4: null,
    accountLast4: null,
    kind: 'spend',
    amountPaise: 100,
    merchant: null,
    eventDate: '2026-01-01',
    refId: null,
    availableLimitPaise: null,
    availableBalancePaise: null,
    billAmountPaise: null,
    minimumDuePaise: null,
    dueDate: null,
    isOtp: false,
    confidence: 'low',
    redactedBody: 'x',
  },
});

beforeEach(() => {
  useFinanceStore.setState({
    smsInbox: [],
    smsAppliedLedger: [],
    otpQuestions: [],
    smsKindHints: {},
    smsMerchantHints: {},
    receivables: [],
    transactions: [],
  });
});

describe('SMS ingestion', () => {
  it('keeps a bill reminder out of auto-apply', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('bill-1', BILL)], [], 'u1');
    const entry = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'bill-1');
    expect(entry).toBeDefined();
    expect(entry!.parsed.kind).toBe('statement');
    expect(entry!.status).toBe('pending');
    expect(useFinanceStore.getState().transactions).toHaveLength(0);
  });

  it('collapses repeated reminders for the same bill', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('bill-1', BILL)], [], 'u1');
    // Same bill, second nudge two hours later (same due date).
    useFinanceStore.getState().ingestCapturedSms([raw('bill-2', BILL, AT + 7_200_000)], [], 'u1');
    expect(useFinanceStore.getState().smsInbox).toHaveLength(1);
  });

  it('never drops pending entries at the 400 cap', () => {
    useFinanceStore.setState({
      smsInbox: Array.from({ length: 400 }, (_, i) => resolved(`h${i}`)),
    });
    useFinanceStore.getState().ingestCapturedSms([raw('fresh', SPEND, AT, 'AX-SBICRD-S')], [], 'u1');
    const inbox = useFinanceStore.getState().smsInbox;
    expect(inbox).toHaveLength(400);
    expect(inbox.some((e) => e.id === 'fresh')).toBe(true);
    // The oldest resolved row made room; pending rows never do.
    expect(inbox.some((e) => e.id === 'h0')).toBe(false);
  });

  it('applies a learned payee name on ingest', () => {
    useFinanceStore.getState().learnSmsMerchant('vpa:abc@ybl', 'Panipuri');
    useFinanceStore.getState().ingestCapturedSms([raw('m1', SPEND, AT, 'AX-SBICRD-S')], [], 'u1');
    const entry = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'm1');
    expect(entry!.parsed.merchant).toBe('Panipuri');
  });

  it('collapses the several messages one bill payment produces into one entry', () => {
    // Reported: two ₹500 bill payments showed FOUR review entries because the
    // bank, the card issuer and BBPS each send their own message.
    const axis = (tail: string) =>
      `Axis Bank Bill payment of INR 500.00 for SBI Card and ref no. Q...${tail} was received on 17-12-26.`;
    const sbi = (tail: string) =>
      `Bill payment of INR 500.00 for SBI Card and ref no. Q...${tail} was received on Axis Bank.`;
    const bbps =
      'We have received payment of Rs.500.00 via BBPS & the same has been credited to your SBI Card.';
    useFinanceStore.getState().ingestCapturedSms(
      [
        raw('p1-a', axis('2491'), AT, 'AX-AXISBK-S'),
        raw('p1-b', sbi('2491'), AT + 20_000, 'AX-SBICRD-S'),
        raw('p1-c', bbps, AT + 40_000, 'AX-SBICRD-S'),
        raw('p2-a', axis('6202'), AT + 60_000, 'AX-AXISBK-S'),
        raw('p2-b', sbi('6202'), AT + 80_000, 'AX-SBICRD-S'),
        raw('p2-c', bbps, AT + 100_000, 'AX-SBICRD-S'),
      ],
      [],
      'u1',
    );
    expect(useFinanceStore.getState().smsInbox).toHaveLength(2);
  });

  it('one payment from the platform, the bank and the card becomes one row', () => {
    // Reported: paying through a platform produces three messages - the
    // platform, the bank and the card - each with its own reference. They
    // are one payment, and the row must keep the card that was used.
    const platform = 'Rs.500.00 paid to Miso via PhonePe. UPI ref 111111111111.';
    const bank = 'Rs.500.00 debited from A/c XX0955 to Miso. Ref no 222222222222.';
    const card = 'Rs.500.00 spent on SBI Credit Card ending 4432 at Miso. RRN 333333333333.';
    useFinanceStore.getState().ingestCapturedSms(
      [
        raw('v1', platform, AT, 'PHONEPE'),
        raw('v2', bank, AT + 15_000, 'AX-SBIBK-S'),
        raw('v3', card, AT + 30_000, 'AX-SBICRD-S'),
      ],
      [],
      'u1',
    );
    const inbox = useFinanceStore.getState().smsInbox;
    expect(inbox).toHaveLength(1);
    expect(inbox[0].parsed.cardLast4).toBe('4432');
    expect(inbox[0].parsed.merchant).toBe('MISO');
  });

  it('two real payments with the same text stay two events', () => {
    const spend = (tail: string) =>
      `Rs.500.00 spent on SBI Credit Card ending 4432 at Miso. RRN ${tail}.`;
    useFinanceStore.getState().ingestCapturedSms(
      [
        raw('r1', spend('111111111111'), AT, 'AX-SBICRD-S'),
        raw('r2', spend('222222222222'), AT + 60_000, 'AX-SBICRD-S'),
      ],
      [],
      'u1',
    );
    expect(useFinanceStore.getState().smsInbox).toHaveLength(2);
  });

  it('the cloud history row hides every sensitive value', () => {
    // Cloud history is kept at the end of the day, but never the card
    // number, the CVV, the expiry or an OTP.
    const body =
      'Rs.500.00 spent on SBI Credit Card 4026 9412 3456 7890 at Miso. CVV 123 Exp 09/28.';
    useFinanceStore.getState().ingestCapturedSms([raw('sec-1', body, AT, 'AX-SBICRD-S')], [], 'u1');
    const entry = useFinanceStore
      .getState()
      .smsInbox.find((e) => e.parsed.id === 'sec-1')!;
    const flat = JSON.stringify(smsCloudRow(entry, 'u1'));
    for (const secret of ['4026', '7890', 'CVV', '09/28']) {
      expect(flat).not.toContain(secret);
    }
  });

  it('the SMS and the email copy of one payment are one row', () => {
    // Reported: "I got a message and I got mail" -> two rows. The email can
    // name no card number and arrive hours later; the amount, payee and day
    // still agree.
    useFinanceStore.getState().ingestCapturedSms(
      [
        {
          id: 'sms-1',
          sender: 'AX-SBICRD-S',
          body: 'Rs.500.00 spent on SBI Credit Card ending 4432 at Miso on 15/12/26. RRN 333333333333.',
          receivedAt: AT,
          source: 'sms' as const,
        },
        {
          id: 'mail-1',
          sender: 'SBI Card <alerts@sbicard.com>',
          body: 'Rs.500.00 spent on your SBI Credit Card at Miso on 15/12/26.',
          receivedAt: AT + 2 * 60 * 60_000,
          source: 'email' as const,
        },
      ],
      [],
      'u1',
    );
    const inbox = useFinanceStore.getState().smsInbox;
    expect(inbox).toHaveLength(1);
    // The kept row keeps the card the SMS knew.
    expect(inbox[0].parsed.cardLast4).toBe('4432');
  });

  it('collapses duplicate review rows persisted before the merge rules', () => {
    const dup = (id: string, at: number) => ({
      id,
      fingerprint: id,
      status: 'pending' as const,
      createdAt: '2026-12-01T00:00:00.000Z',
      parsed: {
        ...resolved(id).parsed,
        id,
        receivedAt: at,
        refId: 'Q2491',
        amountPaise: 50000,
        merchant: 'MISO',
        sender: 'AX-SBICRD-S',
        kind: 'spend' as const,
      },
    });
    useFinanceStore.setState({ smsInbox: [dup('old-1', AT), dup('old-2', AT + 60_000)] });
    useFinanceStore.getState().ingestCapturedSms([raw('fresh', SPEND, AT + 120_000, 'AX-SBICRD-S')], [], 'u1');
    const inbox = useFinanceStore.getState().smsInbox;
    expect(inbox.filter((e) => e.id.startsWith('old'))).toHaveLength(1);
  });

  it('a spend paid from a wallet moves the wallet and logs the transaction', () => {
    useFinanceStore.setState({
      wallets: [{ id: 'phonepe', name: 'PhonePe', amount: 100000 }],
      accounts: [],
      cards: [],
    });
    useFinanceStore.getState().ingestCapturedSms(
      [raw('w-1', 'Rs.200.00 paid to Miso via PhonePe. UPI ref 111111111111.', AT, 'PHONEPE')],
      [],
      'u1',
    );
    useFinanceStore.getState().applySmsEntry('w-1', { walletId: 'phonepe' }, 'u1');
    const state = useFinanceStore.getState();
    expect(state.wallets.find((w) => w.id === 'phonepe')!.amount).toBe(80000);
    expect(
      state.transactions.some((t) => t.paymentMode === 'wallet:PhonePe' && t.amount === 20000),
    ).toBe(true);
  });

  it('the newest balance alert wins over an older spend confirmed later', () => {
    // Reported: the morning balance message did not update the account, and
    // confirming older messages kept moving the balance.
    useFinanceStore.setState({
      accounts: [{ id: 'acc1', title: 'SBI Savings', amount: 5_000_00 }],
      cards: [],
    });
    const spendAt = AT;
    const balanceAt = AT + 60_000;
    useFinanceStore.getState().ingestCapturedSms(
      [
        raw('sp-1', 'Rs.500.00 debited from A/c XX0955. Ref no 222222222222.', spendAt, 'AX-SBIBK-S'),
        raw('bal-1', 'Available balance in your SBI Bank A/c XX0955 is INR 10,000.00.', balanceAt, 'AX-SBIBK-S'),
      ],
      [],
      'u1',
    );
    const inbox = useFinanceStore.getState().smsInbox;
    const balanceEntry = inbox.find((e) => e.parsed.id === 'bal-1')!;
    const spendEntry = inbox.find((e) => e.parsed.id === 'sp-1')!;
    expect(balanceEntry).toBeDefined();
    expect(spendEntry).toBeDefined();
    // Apply the LATEST message first...
    useFinanceStore.getState().applySmsEntry('bal-1', undefined, 'u1');
    expect(useFinanceStore.getState().accounts[0].amount).toBe(10_000_00);
    // ...then confirm the older spend: the balance already includes it, so
    // the account must NOT be reduced again (the transaction is still logged).
    useFinanceStore.getState().applySmsEntry('sp-1', { accountId: 'acc1' }, 'u1');
    expect(useFinanceStore.getState().accounts[0].amount).toBe(10_000_00);
    expect(useFinanceStore.getState().transactions).toHaveLength(1);
  });
});

describe('SMS review save', () => {
  it('a save with no target keeps the entry in review and says why', () => {
    useFinanceStore.setState({ cards: [], accounts: [], wallets: [] });
    useFinanceStore.getState().ingestCapturedSms([raw('sp-1', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsEntry('sp-1', undefined, 'u1');
    expect(result.ok).toBe(false);
    expect(result.reason).toBeTruthy();
    expect(
      useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sp-1')!.status,
    ).toBe('needs_review');
  });

  it('a spend already in the ledger closes as tracked instead of staying pending', () => {
    useFinanceStore.setState({
      cards: [
        {
          id: 'c1',
          name: 'SBI Card',
          network: 'VISA',
          endingWith: '4432',
          billingDay: 20,
          balance: 0,
          dueDate: '2026-12-20T00:00:00.000Z',
        },
      ],
      accounts: [],
      wallets: [],
      transactions: [
        {
          id: 't1',
          type: 'expense',
          amount: 2000,
          currency: 'INR',
          date: new Date(AT).toISOString(),
          category: 'Shopping',
          source: 'manual',
          linkedCardId: 'c1',
        },
      ],
    });
    useFinanceStore.getState().ingestCapturedSms([raw('sp-2', SPEND)], [], 'u1');
    const result = useFinanceStore.getState().applySmsEntry('sp-2', undefined, 'u1');
    expect(result.ok).toBe(true);
    expect(
      useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'sp-2')!.status,
    ).toBe('ignored');
  });
});

describe('OTP merged into its payment', () => {
  const OTP =
    '123456 is your OTP for HDFC Bank Credit Card ending 1060 for a transaction of Rs.500. Valid for 10 mins.';
  const PAYMENT =
    'Rs.500.00 spent on your HDFC Bank Credit Card ending 1060 at SWIGGY on 19/12/26.';

  it('resolves the OTP question when the payment alert lands', () => {
    useFinanceStore.getState().ingestCapturedSms([raw('otp-1', OTP, AT, 'HDFCBK')], [], 'u1');
    expect(
      useFinanceStore.getState().otpQuestions.find((q) => q.id === 'otp-1')?.status,
    ).toBe('open');
    useFinanceStore.getState().ingestCapturedSms([raw('pay-1', PAYMENT, AT + 60_000, 'HDFCBK')], [], 'u1');
    const q = useFinanceStore.getState().otpQuestions.find((x) => x.id === 'otp-1');
    expect(q?.status).toBe('resolved');
    expect(q?.resolvedBy).toBe('pay-1');
  });

  it('drops the OTP review draft once the payment row exists', () => {
    useFinanceStore.getState().ingestCapturedSms(
      [raw('otp-2', OTP, AT, 'HDFCBK')],
      [{ id: 'otp-2', answer: 'yes' }],
      'u1',
    );
    expect(useFinanceStore.getState().smsInbox.some((e) => e.id === 'otp_otp-2')).toBe(true);
    useFinanceStore.getState().ingestCapturedSms([raw('pay-2', PAYMENT, AT + 60_000, 'HDFCBK')], [], 'u1');
    expect(useFinanceStore.getState().smsInbox.some((e) => e.id === 'otp_otp-2')).toBe(false);
    expect(useFinanceStore.getState().smsInbox.some((e) => e.id === 'pay-2')).toBe(true);
  });
});
