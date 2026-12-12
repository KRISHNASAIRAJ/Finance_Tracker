/**
 * Finance sync merge — regression tests for the wallet sync bug.
 *
 * Root cause: useFinanceSync's inline merge was add-only. It replaced
 * matching rows but KEPT locals missing from the cloud, and pushMissingRows
 * then resurrected them on the next pull. A balance zeroed (or a wallet
 * deleted) on the web therefore never reached the phone — the stale local
 * row won forever. The merge now delegates to reconcileById (cloud-wins
 * with pending-write protection), the same merge every other module uses.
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
        onAuthStateChange: jest.fn(() => ({
          data: { subscription: { unsubscribe: jest.fn() } },
        })),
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
  getPendingEntityIds: jest.fn(async () => new Set<string>()),
}));

import { _internal } from '../hooks/useFinanceSync';
import { useFinanceStore } from '../store';
import { clearPendingRegistry, registerPending } from '../../../services/pendingRegistry';

const table = (name: string) => {
  const t = _internal.find((x: any) => x.supabaseTable === name);
  if (!t) throw new Error(`no sync table ${name}`);
  return t;
};

const walletRow = (id: string, amount: number, name = id) => ({ id, name, amount, user_id: 'u1' });

beforeEach(() => {
  clearPendingRegistry();
  useFinanceStore.setState({
    wallets: [
      { id: 'amazon_pay', name: 'Amazon Pay', amount: 50000 },
      { id: 'phonepe', name: 'PhonePe', amount: 25000 },
    ],
    accounts: [],
    transactions: [],
    cards: [],
    receivables: [],
    fixedExpenses: [],
    expectedIncomes: [],
    payzappLoads: [],
    categoryBudgets: [],
  });
});

afterEach(() => clearPendingRegistry());

describe('finance sync merge — wallets (cloud-wins)', () => {
  it('a balance zeroed on the web overwrites the phone copy', () => {
    table('wallets').mergeIntoStore(
      [walletRow('amazon_pay', 0), walletRow('phonepe', 25000)],
      new Set<string>(),
    );
    const wallets = useFinanceStore.getState().wallets;
    expect(wallets.find((w) => w.id === 'amazon_pay')?.amount).toBe(0);
    expect(wallets.find((w) => w.id === 'phonepe')?.amount).toBe(25000);
  });

  it('a wallet deleted on the web is dropped on the phone (no resurrection)', () => {
    table('wallets').mergeIntoStore([walletRow('amazon_pay', 50000)], new Set<string>());
    expect(useFinanceStore.getState().wallets.map((w) => w.id)).toEqual(['amazon_pay']);
  });

  it('adds brand-new cloud wallets', () => {
    table('wallets').mergeIntoStore(
      [walletRow('amazon_pay', 50000), walletRow('phonepe', 25000), walletRow('zepto', 7000)],
      new Set<string>(),
    );
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'zepto')?.amount).toBe(7000);
  });

  it('keeps a locally edited wallet when its write is still pending', () => {
    // User edited the balance on the phone; the queue op has not flushed
    // yet, so the (stale) cloud row must not overwrite it.
    table('wallets').mergeIntoStore(
      [walletRow('amazon_pay', 50000), walletRow('phonepe', 25000)],
      new Set(['wallets|amazon_pay']),
    );
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'amazon_pay')?.amount).toBe(50000);
  });

  it('keeps a wallet edited during the fetch (merge-time pending re-check)', () => {
    // The user's reported flip-flop: edit lands AFTER the pull snapshot.
    registerPending('wallets|amazon_pay');
    table('wallets').mergeIntoStore(
      [walletRow('amazon_pay', 999999), walletRow('phonepe', 25000)],
      new Set<string>(),
    );
    expect(useFinanceStore.getState().wallets.find((w) => w.id === 'amazon_pay')?.amount).toBe(50000);
  });

  it('no-op pull keeps the same array reference (no repaint)', () => {
    const before = useFinanceStore.getState().wallets;
    table('wallets').mergeIntoStore(
      [walletRow('amazon_pay', 50000, 'Amazon Pay'), walletRow('phonepe', 25000, 'PhonePe')],
      new Set<string>(),
    );
    expect(useFinanceStore.getState().wallets).toBe(before);
  });
});

describe('finance sync merge — other tables follow the same rule', () => {
  it('drops web-deleted bank accounts and applies web edits', () => {
    useFinanceStore.setState({
      accounts: [
        { id: 'acc1', title: 'HDFC Bank', amount: 100000 },
        { id: 'acc2', title: 'SBI', amount: 200000 },
      ] as never,
    });
    table('bank_accounts').mergeIntoStore(
      [{ id: 'acc1', title: 'HDFC Bank', amount: 0, user_id: 'u1' }],
      new Set<string>(),
    );
    const accounts = useFinanceStore.getState().accounts;
    expect(accounts).toHaveLength(1);
    expect(accounts[0].amount).toBe(0);
  });
});
