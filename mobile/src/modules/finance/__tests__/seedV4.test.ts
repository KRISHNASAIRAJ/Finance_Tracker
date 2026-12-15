/**
 * Fixed-expense seed v4 + the scheduled 2027-01-01 amount changes.
 * The cloud pull/sync queue is mocked so the flows run fully offline.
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
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { enqueue } from '../../../services/syncQueue';
import {
  useFinanceStore, seedFixedExpenseFixesV4, seedFixedExpenseFixesV5, applyScheduledFixedExpenseChanges,
  activateInvescoFlexiCapSIP, repairInvescoPaidState, dedupeFixedExpenses, type FixedExpense,
} from '../store';

const FIX_FLAG = 'meridian-fixed-expense-fixes-v4';
const SCHEDULE_FLAG = 'meridian-fixed-expense-schedule-v4';
const INVESCO_FLAG = 'meridian-invesco-flexicap-sip-v1';
const EDELWEISS_FLAG = 'meridian-fixed-expense-fixes-v5';

const freezeAt = (iso: string) => jest.setSystemTime(new Date(iso));
const applySchedule = () => applyScheduledFixedExpenseChanges('u1');
const expectOneInvesco = () =>
  expect(rows().filter((f) => (f.name || '').toLowerCase().includes('invesco'))).toHaveLength(1);

const fx = (over: Partial<FixedExpense>): FixedExpense =>
  ({
    id: 'fx',
    name: 'Fixed',
    amount: 100000,
    billingDay: 1,
    category: 'Investments',
    lastPaidMonth: '',
    dueDate: new Date(2026, 11, 1).toISOString(),
    ...over,
  } as FixedExpense);

const seedRows = () =>
  useFinanceStore.setState({
    fixedExpenses: [
      fx({ id: 'fx_rent', name: 'Flat Rent', amount: 1040000, category: 'Rent' }),
      fx({ id: 'fx_mid', name: 'HDFC Mid Cap Opportunities', amount: 100000 }),
      fx({ id: 'fx_small', name: 'HDFC Small Cap Fund', amount: 100000 }),
      fx({ id: 'fx_emerg', name: 'Emergency Fund SIP', amount: 12000, billingDay: 31 }),
    ],
    cards: [],
    transactions: [],
    receivables: [],
    accounts: [],
    expectedIncomes: [],
    payzappLoads: [],
    categoryBudgets: [],
  });

const rows = () => useFinanceStore.getState().fixedExpenses;
const findByName = (needle: string) =>
  rows().find((f) => (f.name || '').toLowerCase().includes(needle));

describe('Fixed expense seed v4', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    jest.useFakeTimers();
    freezeAt('2026-11-11T10:00:00+05:30');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('retires the Emergency Fund SIP, adds Invesco ₹1,000 and Motilal ₹500, arms the 2027 schedule', async () => {
    await seedFixedExpenseFixesV4('u1');

    expect(findByName('emergency')).toBeUndefined();

    const invesco = findByName('invesco');
    expect(invesco?.amount).toBe(100000);
    expect(invesco?.billingDay).toBe(1);
    expect(invesco?.lastPaidMonth).toBe('2026-12');
    const due = new Date(invesco!.dueDate);
    expect(due.getFullYear()).toBe(2027);
    expect(due.getMonth()).toBe(0);
    expect(due.getDate()).toBe(1);

    expect(findByName('motilal')?.amount).toBe(50000);

    expect(await AsyncStorage.getItem(SCHEDULE_FLAG)).toBe('pending');
    expect(await AsyncStorage.getItem(FIX_FLAG)).toBe('done');
  });

  it('does not duplicate rows when it runs again', async () => {
    await seedFixedExpenseFixesV4('u1');
    await seedFixedExpenseFixesV4('u1');

    expectOneInvesco();
    expect(rows().filter((f) => (f.name || '').toLowerCase().includes('motilal'))).toHaveLength(1);
    expect(rows().filter((f) => (f.name || '').toLowerCase().includes('emergency'))).toHaveLength(0);
  });
});

describe('Scheduled 2027-01-01 fixed-expense changes', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does nothing before the effective date', async () => {
    freezeAt('2026-11-11T10:00:00+05:30');
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');

    await applySchedule();

    expect(findByName('mid cap')?.amount).toBe(100000);
    expect(findByName('small cap')?.amount).toBe(100000);
    expect(await AsyncStorage.getItem(SCHEDULE_FLAG)).toBe('pending');
  });

  it('applies mid/small cap ₹500 and Motilal ₹1,000 on the effective date', async () => {
    freezeAt('2026-11-11T10:00:00+05:30');
    await seedFixedExpenseFixesV4('u1');
    expect(findByName('motilal')?.amount).toBe(50000);

    freezeAt('2027-01-05T10:00:00+05:30');
    await applySchedule();

    expect(findByName('mid cap')?.amount).toBe(50000);
    expect(findByName('small cap')?.amount).toBe(50000);
    expect(findByName('motilal')?.amount).toBe(100000);
    expect(findByName('invesco')?.amount).toBe(100000);
    expect(await AsyncStorage.getItem(SCHEDULE_FLAG)).toBe('done');
  });

  it('bumps a pre-seeded Motilal row from ₹500 to ₹1,000', async () => {
    freezeAt('2027-01-05T10:00:00+05:30');
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_moti', name: 'Motilal Oswal Green', amount: 50000 }),
      ],
    });

    await applySchedule();

    expect(rows().find((f) => f.id === 'fx_moti')?.amount).toBe(100000);
  });

  it('is a no-op once the schedule flag is done', async () => {
    freezeAt('2027-01-05T10:00:00+05:30');
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'done');
    seedRows();

    await applySchedule();

    expect(findByName('mid cap')?.amount).toBe(100000);
  });
});

describe('Invesco Flexi Cap SIP activation', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-01T10:00:00+05:30'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('turns a parked row into an active ₹1,000 SIP due on the 1st', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({
          id: 'fx_inv', name: 'Invesco Flexi Cap SIP', amount: 100000,
          billingDay: 1, category: 'Investments', lastPaidMonth: '2026-12',
          dueDate: new Date(2027, 0, 1).toISOString(),
        }),
      ],
    });

    await activateInvescoFlexiCapSIP('u1');

    const invesco = rows().find((f) => f.id === 'fx_inv')!;
    expect(invesco.name).toBe('Invesco Flexi Cap SIP');
    expect(invesco.amount).toBe(100000);
    expect(invesco.billingDay).toBe(1);
    expect(invesco.category).toBe('Investments');
    expect(invesco.lastPaidMonth).toBe('');
    const due = new Date(invesco.dueDate);
    expect(due.getMonth()).toBe(0); // next 1st is 1 Jan 2027
    expect(due.getDate()).toBe(1);
    expect(await AsyncStorage.getItem(INVESCO_FLAG)).toBe('done');
  });

  it('creates the row when no Invesco entry exists', async () => {
    await activateInvescoFlexiCapSIP('u1');

    expectOneInvesco();
    expect(findByName('invesco')?.amount).toBe(100000);
    expect(findByName('invesco')?.lastPaidMonth).toBe('');
  });

  it('collapses duplicate copies to exactly one', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_inv_a', name: 'Invesco Flexi Cap SIP', lastPaidMonth: '2026-12' }),
        fx({ id: 'fx_inv_b', name: 'Invesco Flexi Cap SIP', lastPaidMonth: '2026-12' }),
      ],
    });

    await activateInvescoFlexiCapSIP('u1');

    expectOneInvesco();
  });

  it('is a no-op once its flag is done', async () => {
    await AsyncStorage.setItem(INVESCO_FLAG, 'done');

    await activateInvescoFlexiCapSIP('u1');

    expect(findByName('invesco')).toBeUndefined();
  });
});

describe('Invesco paid-state integrity', () => {
  const paidTx = () => ({
    id: 'tx_inv',
    type: 'fixed_expense',
    amount: 100000,
    currency: 'INR',
    date: new Date('2026-12-01T10:00:00+05:30').toISOString(),
    category: 'Investments',
    notes: 'Invesco Flexi Cap SIP — Paid',
    source: 'manual',
  });

  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    (enqueue as jest.Mock).mockClear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-02T10:00:00+05:30'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('activation never un-pays a month with a real payment', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        fx({
          id: 'fx_inv', name: 'Invesco Flexi Cap SIP',
          lastPaidMonth: '2026-12', dueDate: new Date(2027, 0, 1).toISOString(),
        }),
      ],
      transactions: [paidTx() as never],
    });

    await activateInvescoFlexiCapSIP('u1');

    expect(rows().find((f) => f.id === 'fx_inv')?.lastPaidMonth).toBe('2026-12');
  });

  it('queues the full row when marking paid, so a missing cloud row is recreated', () => {
    useFinanceStore.setState({
      fixedExpenses: [
        fx({ id: 'fx_inv', name: 'Invesco Flexi Cap SIP', amount: 100000, billingDay: 1, category: 'Investments' }),
      ],
      transactions: [],
    });

    useFinanceStore.getState().payFixedExpenseWithAmount('fx_inv', 100000, 'u1');

    const call = (enqueue as jest.Mock).mock.calls.find(([entity]) => entity === 'fixed_expenses');
    expect(call?.[1]).toBe('create');
    expect(call?.[2]).toMatchObject({
      id: 'fx_inv', name: 'Invesco Flexi Cap SIP', amount: 100000,
      billing_day: 1, category: 'Investments', last_paid_month: '2026-12', user_id: 'u1',
    });
  });

  it('repairs a cleared paid month exactly once', async () => {
    useFinanceStore.setState({
      fixedExpenses: [fx({ id: 'fx_inv', name: 'Invesco Flexi Cap SIP', lastPaidMonth: '' })],
      transactions: [paidTx() as never],
    });

    await repairInvescoPaidState('u1');

    expect(rows().find((f) => f.id === 'fx_inv')?.lastPaidMonth).toBe('2026-12');
    expect(
      (enqueue as jest.Mock).mock.calls.some(([e, a]) => e === 'fixed_expenses' && a === 'create'),
    ).toBe(true);

    // Once repaired, a deliberate unmark is not resurrected.
    useFinanceStore.setState({
      fixedExpenses: [fx({ id: 'fx_inv', name: 'Invesco Flexi Cap SIP', lastPaidMonth: '' })],
    });
    await repairInvescoPaidState('u1');
    expect(rows().find((f) => f.id === 'fx_inv')?.lastPaidMonth).toBe('');
  });
});

describe('Fixed expense de-duplication', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-02T10:00:00+05:30'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps the electricity row paid this month and drops the duplicate', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_elec_paid', name: 'Electricity Bill', amount: 28200,
             lastPaidMonth: '2026-12', dueDate: new Date(2027, 1, 1).toISOString() }),
        fx({ id: 'fx_elec_dup', name: 'Electricity Bill', amount: 26400,
             lastPaidMonth: '', dueDate: new Date(2027, 0, 1).toISOString() }),
      ],
    });

    await dedupeFixedExpenses('u1');

    const elec = rows().filter((f) => (f.name || '').toLowerCase().includes('electricity'));
    expect(elec).toHaveLength(1);
    expect(elec[0].id).toBe('fx_elec_paid');
    expect(elec[0].amount).toBe(28200);
    expect(elec[0].lastPaidMonth).toBe('2026-12');
  });

  it('keeps the furthest due date when neither duplicate is paid', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_a', name: 'Electricity Bill', amount: 10000,
             dueDate: new Date(2027, 0, 1).toISOString() }),
        fx({ id: 'fx_b', name: 'Electricity Bill', amount: 20000,
             dueDate: new Date(2027, 1, 1).toISOString() }),
      ],
    });

    await dedupeFixedExpenses('u1');

    expect(rows().filter((f) => f.id === 'fx_a' || f.id === 'fx_b')).toHaveLength(1);
    expect(rows().find((f) => f.id === 'fx_b')).toBeDefined();
  });

  it('does not merge different names', async () => {
    const before = rows().length;
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_other', name: 'Water Bill', amount: 10000 }),
      ],
    });

    await dedupeFixedExpenses('u1');

    expect(rows()).toHaveLength(before + 1);
  });
});

describe('Edelweiss Recent IPO Fund SIP (seed v5)', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    seedRows();
    (enqueue as jest.Mock).mockClear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('seeds a parked ₹1,000 Investments row due 2027-01-01 in Dec 2026', async () => {
    freezeAt('2026-12-11T10:00:00+05:30');
    await seedFixedExpenseFixesV5('u1');

    const edel = findByName('edelweiss');
    expect(edel?.name).toBe('Edelweiss Recent IPO Fund');
    expect(edel?.amount).toBe(100000);
    expect(edel?.billingDay).toBe(1);
    expect(edel?.category).toBe('Investments');
    // Parked via startsOn — NOT paid in December (the old sentinel month
    // rendered as paid all month, which was the reported bug).
    expect(edel?.lastPaidMonth).toBe('');
    expect(edel?.startsOn?.slice(0, 10)).toBe('2027-01-01');
    const due = new Date(edel!.dueDate);
    expect(due.getFullYear()).toBe(2027);
    expect(due.getMonth()).toBe(0);
    expect(due.getDate()).toBe(1);
    expect(await AsyncStorage.getItem(EDELWEISS_FLAG)).toBe('done');

    const call = (enqueue as jest.Mock).mock.calls.find(([entity]) => entity === 'fixed_expenses');
    expect(call?.[1]).toBe('create');
    expect(call?.[2]).toMatchObject({
      name: 'Edelweiss Recent IPO Fund', amount: 100000,
      billing_day: 1, category: 'Investments', last_paid_month: '', user_id: 'u1',
    });
    expect(String((call?.[2] as any)?.starts_on).slice(0, 10)).toBe('2027-01-01');

    await seedFixedExpenseFixesV5('u1');
    expect(rows().filter((f) => (f.name || '').toLowerCase().includes('edelweiss'))).toHaveLength(1);
  });

  it('creates the row active when first run on/after 2027-01-01', async () => {
    freezeAt('2027-01-05T10:00:00+05:30');
    await seedFixedExpenseFixesV5('u1');

    const edel = findByName('edelweiss');
    expect(edel?.amount).toBe(100000);
    expect(edel?.lastPaidMonth).toBe('');
  });

  it('respects an existing Edelweiss row instead of overwriting it', async () => {
    freezeAt('2026-12-11T10:00:00+05:30');
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_edel', name: 'Edelweiss Recent IPO Fund', amount: 250000 }),
      ],
    });

    await seedFixedExpenseFixesV5('u1');

    const edels = rows().filter((f) => (f.name || '').toLowerCase().includes('edelweiss'));
    expect(edels).toHaveLength(1);
    expect(edels[0].id).toBe('fx_edel');
    expect(edels[0].amount).toBe(250000);
  });

  it('activates the parked row on 2027-01-01 via the scheduled changes', async () => {
    freezeAt('2026-12-11T10:00:00+05:30');
    await seedFixedExpenseFixesV5('u1');
    // Parked via startsOn — December must NOT read as paid.
    expect(findByName('edelweiss')?.lastPaidMonth).toBe('');
    expect(findByName('edelweiss')?.startsOn?.slice(0, 10)).toBe('2027-01-01');

    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    freezeAt('2027-01-05T10:00:00+05:30');
    await applyScheduledFixedExpenseChanges('u1');

    const edel = findByName('edelweiss');
    expect(edel?.amount).toBe(100000);
    expect(edel?.lastPaidMonth).toBe('');
    expect(edel?.startsOn?.slice(0, 10)).toBe('2027-01-01');
    expect(await AsyncStorage.getItem(SCHEDULE_FLAG)).toBe('done');
  });

  it('repairs a legacy sentinel row immediately (not paid in December)', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_edel', name: 'Edelweiss Recent IPO Fund', lastPaidMonth: '2026-12' }),
      ],
    });
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    freezeAt('2026-12-13T10:00:00+05:30');

    await applyScheduledFixedExpenseChanges('u1');

    const edel = rows().find((f) => f.id === 'fx_edel');
    expect(edel?.lastPaidMonth).toBe('');
    expect(edel?.startsOn?.slice(0, 10)).toBe('2027-01-01');
    // Schedule stays armed for January.
    expect(await AsyncStorage.getItem(SCHEDULE_FLAG)).toBe('pending');
  });

  it('sets the electricity default to ₹264 from 2027-01-01', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_elec', name: 'Electricity Bill', amount: 50000, category: 'Utilities' }),
      ],
    });
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    freezeAt('2026-12-20T10:00:00+05:30');
    await applyScheduledFixedExpenseChanges('u1');
    expect(rows().find((f) => f.id === 'fx_elec')?.amount).toBe(50000); // untouched in December

    freezeAt('2027-01-02T10:00:00+05:30');
    await applyScheduledFixedExpenseChanges('u1');
    expect(rows().find((f) => f.id === 'fx_elec')?.amount).toBe(26400);
  });

  it('never un-pays a January Edelweiss payment during activation', async () => {
    useFinanceStore.setState({
      fixedExpenses: [
        ...rows(),
        fx({ id: 'fx_edel', name: 'Edelweiss Recent IPO Fund', lastPaidMonth: '2027-01' }),
      ],
    });
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    freezeAt('2027-01-05T10:00:00+05:30');

    await applyScheduledFixedExpenseChanges('u1');

    expect(rows().find((f) => f.id === 'fx_edel')?.lastPaidMonth).toBe('2027-01');
  });

  it('creates the row active on the effective date if the seed never ran', async () => {
    await AsyncStorage.setItem(SCHEDULE_FLAG, 'pending');
    freezeAt('2027-01-05T10:00:00+05:30');

    await applyScheduledFixedExpenseChanges('u1');

    const edel = findByName('edelweiss');
    expect(edel?.amount).toBe(100000);
    expect(edel?.billingDay).toBe(1);
    expect(edel?.category).toBe('Investments');
    expect(edel?.lastPaidMonth).toBe('');
  });
});
