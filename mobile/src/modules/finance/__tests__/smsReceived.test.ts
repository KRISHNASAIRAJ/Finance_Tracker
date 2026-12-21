/**
 * A credit alert that is really lent money coming back: the confirm sheet's
 * "Received" path settles the chosen lent entry and can undo it.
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

const AT = Date.parse('2026-12-14T10:13:00.000Z');
const HDFC_CREDIT =
  'Credit Alert! Rs.2000.00 credited to HDFC Bank A/c XX0955 on 14-12-26 from VPA *k939@axl (UPI 783370382468).';

beforeEach(() => {
  useFinanceStore.setState({
    receivables: [],
    receiveLog: [],
    smsInbox: [],
    smsAppliedLedger: [],
    otpQuestions: [],
    smsKindHints: {},
  });
});

describe('SMS credit received → lent settlement', () => {
  it('settles the remaining amount on the chosen entry and undoes it', () => {
    useFinanceStore.getState().addReceivable(
      {
        personName: 'Asha',
        amount: 300000,
        paidAmount: 0,
        note: 'Trip',
        dueDate: '2026-12-20T00:00:00.000Z',
        type: 'lent',
      },
      'u1',
    );
    const rec = useFinanceStore.getState().receivables[0];

    useFinanceStore.getState().ingestCapturedSms(
      [{ id: 'm1', sender: 'AX-HDFCBK-S', body: HDFC_CREDIT, receivedAt: AT, source: 'sms' }],
      [],
      'u1',
    );
    const sms = useFinanceStore.getState().smsInbox.find((e) => e.parsed.id === 'm1');
    expect(sms).toBeDefined();
    // The parser must flag this as a credit (the trigger for the Received option).
    expect(sms!.parsed.kind).toBe('credit');

    useFinanceStore.getState().applySmsEntry(
      sms!.id,
      { receivableId: rec.id, amountPaise: 200000 },
      'u1',
    );

    let after = useFinanceStore.getState().receivables.find((r) => r.id === rec.id)!;
    expect(after.paidAmount).toBe(200000);
    expect(after.status).toBe('partial');
    expect(useFinanceStore.getState().smsInbox.find((e) => e.id === sms!.id)?.status).toBe('applied');

    useFinanceStore.getState().undoSmsEntry(sms!.id, 'u1');
    after = useFinanceStore.getState().receivables.find((r) => r.id === rec.id)!;
    expect(after.paidAmount).toBe(0);
    expect(after.status).toBe('pending');
  });

  it('remembers a learned type by message template', () => {
    useFinanceStore.getState().learnSmsKind('credit alert <amt> credited', 'received');
    expect(useFinanceStore.getState().smsKindHints['credit alert <amt> credited']).toBe('received');
  });

  it('keeps identical credits with different references and merges the notification copy', () => {
    const body = (ref: string) =>
      `Credit Alert! Rs.500.00 credited to HDFC Bank A/c XX0955 on 14-12-26 from VPA *k939@axl (UPI ${ref}).`;
    useFinanceStore.getState().ingestCapturedSms(
      [
        { id: 'a', sender: 'AX-HDFCBK-S', body: body('111111111111'), receivedAt: AT, source: 'sms' },
        { id: 'b', sender: 'AX-HDFCBK-S', body: body('222222222222'), receivedAt: AT, source: 'sms' },
        { id: 'c', sender: 'com.hdfc', body: body('111111111111'), receivedAt: AT + 5000, source: 'notification' },
      ],
      [],
      'u1',
    );
    const ids = useFinanceStore.getState().smsInbox.map((e) => e.parsed.id);
    expect(ids).toEqual(expect.arrayContaining(['a', 'b']));
    expect(ids).not.toContain('c');
  });
});
