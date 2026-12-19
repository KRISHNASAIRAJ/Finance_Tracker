/**
 * Receive log cloud backup (receive_logs table, migration 0065).
 *
 * Rule under test: every Receive action appends an entry locally AND backs
 * it up through the sync queue; pulls union-merge so cloud entries restore
 * a fresh device and local-only entries are never dropped. Entries are
 * never deleted.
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
  parseReceiveLogBreakdown,
  receiveLogToRow,
  receiveLogFromRow,
  mergeReceiveLogEntries,
  type ReceiveLogEntry,
  type Receivable,
} from '../store';

const enqueueMock = enqueue as jest.Mock;

const logEntry = (over: Partial<ReceiveLogEntry> & { id: string }): ReceiveLogEntry => ({
  date: '2026-12-12T10:00:00.000Z',
  personName: 'Rahul',
  type: 'lent',
  amount: 100000,
  unapplied: 0,
  breakdown: [{ label: 'CARD', date: '2026-12-20T00:00:00.000Z', applied: 100000 }],
  ...over,
});

const receivable = (over: Partial<Receivable> & { id: string }): Receivable => ({
  personName: 'Rahul',
  amount: 100000,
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

describe('receive log cloud backup — store writes', () => {
  it('addReceiveLog enqueues a receive_logs create with the full row', () => {
    useFinanceStore.getState().addReceiveLog(
      {
        personName: 'Rahul',
        type: 'lent',
        amount: 100000,
        unapplied: 20000,
        breakdown: [{ label: 'CARD', date: '2026-12-20T00:00:00.000Z', applied: 80000 }],
      },
      'u1',
    );

    const local = useFinanceStore.getState().receiveLog;
    expect(local).toHaveLength(1);

    const call = enqueueMock.mock.calls.find((c) => c[0] === 'receive_logs');
    expect(call).toBeDefined();
    expect(call![1]).toBe('create');
    expect(call![2]).toMatchObject({
      id: local[0].id,
      user_id: 'u1',
      person_name: 'Rahul',
      type: 'lent',
      amount: 100000,
      unapplied: 20000,
      date: local[0].date,
    });
    expect(JSON.parse(call![2].breakdown_json as string)).toEqual([
      { label: 'CARD', date: '2026-12-20T00:00:00.000Z', applied: 80000 },
    ]);
  });

  it('single-entry and group receives both back up their log entry with the caller user id', () => {
    useFinanceStore.setState({ receivables: [receivable({ id: 'a', amount: 100000 })] });
    useFinanceStore.getState().markReceivablePayment('a', 50000, 'u1');
    useFinanceStore.getState().receiveForPerson('Rahul', 'lent', 30000, 'u9');

    const creates = enqueueMock.mock.calls.filter((c) => c[0] === 'receive_logs' && c[1] === 'create');
    expect(creates).toHaveLength(2);
    expect(creates[0][2]).toMatchObject({ user_id: 'u1', amount: 50000 });
    expect(creates[1][2]).toMatchObject({ user_id: 'u9', amount: 30000 });
    // Both entries are in the local log, newest first.
    expect(useFinanceStore.getState().receiveLog.map((e) => e.amount)).toEqual([30000, 50000]);
  });

  it('receive log is no longer locally capped at 100 entries', () => {
    for (let i = 0; i < 105; i++) {
      useFinanceStore.getState().addReceiveLog({
        personName: 'Rahul',
        type: 'lent',
        amount: 1000,
        unapplied: 0,
        breakdown: [],
      });
    }
    expect(useFinanceStore.getState().receiveLog).toHaveLength(105);
  });
});

describe('receive log cloud backup — row mapping', () => {
  it('round-trips entry → row → entry', () => {
    const entry = logEntry({ id: 'log1', unapplied: 5000 });
    const row = receiveLogToRow(entry, 'u1');
    expect(receiveLogFromRow(row)).toEqual(entry);
  });

  it('parses breakdown from JSON text, arrays, and junk defensively', () => {
    expect(parseReceiveLogBreakdown('[{"label":"A","date":"2026-01-01","applied":123}]')).toEqual([
      { label: 'A', date: '2026-01-01', applied: 123 },
    ]);
    expect(parseReceiveLogBreakdown([{ label: 'B', date: '2026-01-02', applied: 50 }])).toEqual([
      { label: 'B', date: '2026-01-02', applied: 50 },
    ]);
    expect(parseReceiveLogBreakdown('not json')).toEqual([]);
    expect(parseReceiveLogBreakdown(null)).toEqual([]);
    expect(parseReceiveLogBreakdown(42)).toEqual([]);
  });

  it('maps unknown cloud types to lent and coerces amounts', () => {
    const mapped = receiveLogFromRow({
      id: 'x',
      person_name: 'Amit',
      type: 'weird',
      amount: '2500',
      unapplied: undefined,
      breakdown_json: '[]',
      date: '2026-12-01T00:00:00.000Z',
    });
    expect(mapped.type).toBe('lent');
    expect(mapped.amount).toBe(2500);
    expect(mapped.unapplied).toBe(0);
  });
});

describe('receive log cloud backup — union merge', () => {
  const newer = logEntry({ id: 'new', date: '2026-12-12T10:00:00.000Z' });
  const older = logEntry({ id: 'old', date: '2026-12-10T10:00:00.000Z', amount: 50000 });

  it('restores cloud-only entries (fresh device) sorted newest first', () => {
    const merged = mergeReceiveLogEntries([], [older, newer]);
    expect(merged.map((e) => e.id)).toEqual(['new', 'old']);
  });

  it('keeps local-only entries (offline / first-time backfill) when cloud is empty', () => {
    const merged = mergeReceiveLogEntries([newer], []);
    expect(merged.map((e) => e.id)).toEqual(['new']);
  });

  it('unions both sides without dropping or duplicating', () => {
    const merged = mergeReceiveLogEntries([newer], [older, logEntry({ ...newer })]);
    expect(merged.map((e) => e.id)).toEqual(['new', 'old']);
  });

  it('cloud row wins for a matching id unless the local row is pending', () => {
    const cloudVersion = logEntry({ id: 'new', amount: 999 });
    const localVersion = logEntry({ id: 'new', amount: 111 });

    expect(mergeReceiveLogEntries([localVersion], [cloudVersion])[0].amount).toBe(999);

    const pending = new Set(['receive_logs|new']);
    expect(mergeReceiveLogEntries([localVersion], [cloudVersion], pending)[0].amount).toBe(111);
  });

  it('returns the local array reference when nothing changed (no repaint)', () => {
    const local = [newer, older];
    const merged = mergeReceiveLogEntries(local, [logEntry({ ...older }), logEntry({ ...newer })]);
    expect(merged).toBe(local);
  });
});
