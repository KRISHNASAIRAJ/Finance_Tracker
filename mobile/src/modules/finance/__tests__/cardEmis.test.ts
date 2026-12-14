/**
 * Card EMIs — period math (frequency + installments cap) and the auto-post
 * of due charges on the card's billing day. Charges carry deterministic ids
 * (emi_<emiId>_<YYYY-MM>) so replays upsert instead of duplicating, and
 * land in the card balance/outstanding totals.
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
import {
  useFinanceStore,
  applyDueCardEmis,
  emiDuePeriods,
  nextEmiPeriod,
  cardEmiMonthlyTotal,
  cardEmiCurrentStatement,
  emiChargeDate,
  emiIsFinished,
  emiPaidCount,
  nextEmiCharge,
  emiChargeId,
  parseCardEmis,
  type CardEmi,
  type CreditCard,
} from '../store';

const emi = (over: Partial<CardEmi>): CardEmi => ({
  id: 'emi_phone',
  label: 'Phone',
  amountPaise: 100000,
  frequencyMonths: 1,
  startMonth: '2026-10',
  installmentsTotal: 0,
  ...over,
});

describe('EMI period math', () => {
  it('monthly periods from start through the current month', () => {
    expect(emiDuePeriods(emi({}), '2026-12')).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('quarterly and custom frequencies step by N months', () => {
    expect(emiDuePeriods(emi({ frequencyMonths: 3, startMonth: '2026-01' }), '2026-12'))
      .toEqual(['2026-01', '2026-04', '2026-07', '2026-10']);
    expect(emiDuePeriods(emi({ frequencyMonths: 2, startMonth: '2026-11' }), '2027-02'))
      .toEqual(['2026-11', '2027-01']);
  });

  it('caps at installmentsTotal', () => {
    expect(emiDuePeriods(emi({ installmentsTotal: 2, startMonth: '2026-11' }), '2027-03'))
      .toEqual(['2026-11', '2026-12']);
  });

  it('nextEmiPeriod returns the upcoming period, null when finished', () => {
    expect(nextEmiPeriod(emi({}), '2026-12')).toBe('2027-01');
    expect(nextEmiPeriod(emi({ installmentsTotal: 2, startMonth: '2026-11' }), '2026-12')).toBeNull();
    expect(nextEmiPeriod(emi({ installmentsTotal: 2, startMonth: '2026-11' }), '2026-11')).toBe('2026-12');
  });

  it('monthly total excludes finished EMIs', () => {
    const card = {
      billingDay: 28,
      emis: [
        emi({ id: 'a' }),
        emi({ id: 'b', installmentsTotal: 1, startMonth: '2026-11', amountPaise: 50000 }),
      ],
    } as Pick<CreditCard, 'emis' | 'billingDay'>;
    expect(cardEmiMonthlyTotal(card, new Date('2026-12-13T10:00:00+05:30'))).toBe(100000);
  });

  it('counts an installment only after its exact charge day', () => {
    // Started last month, charges on the 28th: Nov is paid, Dec is not yet.
    const startedLastMonth = emi({ startMonth: '2026-11', chargeDay: 28, installmentsTotal: 2 });
    const now = new Date('2026-12-13T10:00:00+05:30');
    expect(emiPaidCount(startedLastMonth, 25, now)).toBe(1);
    expect(emiIsFinished(startedLastMonth, 25, now)).toBe(false);
    expect(nextEmiCharge(startedLastMonth, 25, now)?.period).toBe('2026-12');
    // After the 28th the second charge is real and the plan finishes.
    expect(emiIsFinished(startedLastMonth, 25, new Date('2026-12-29T10:00:00+05:30'))).toBe(true);
  });

  it('clamps the charge day to the month length', () => {
    const e = emi({ startMonth: '2026-02', chargeDay: 31 });
    expect(emiChargeDate(e, '2026-02', 25).getDate()).toBe(28);
  });

  it('a charge after the billing day belongs to the coming statement', () => {
    const now = new Date('2026-12-13T10:00:00+05:30');
    const before = emi({ startMonth: '2026-12', chargeDay: 20, installmentsTotal: 1 });
    const after = emi({ startMonth: '2026-12', chargeDay: 26, installmentsTotal: 1 });
    expect(cardEmiCurrentStatement({ billingDay: 25, emis: [before] }, now)).toBe(100000);
    expect(cardEmiCurrentStatement({ billingDay: 25, emis: [after] }, now)).toBe(0);
  });

  it('deterministic charge ids', () => {
    expect(emiChargeId('emi_phone', '2026-12')).toBe('emi_emi_phone_2026-12');
  });

  it('parseCardEmis survives garbage and legacy shapes', () => {
    expect(parseCardEmis(undefined)).toEqual([]);
    expect(parseCardEmis('not json')).toEqual([]);
    expect(parseCardEmis([{ label: 'TV', amountPaise: 250000, startMonth: '2026-12' }]))
      .toEqual([expect.objectContaining({ label: 'TV', amountPaise: 250000, frequencyMonths: 1, installmentsTotal: 0 })]);
    expect(parseCardEmis([{ amountPaise: 100 }])).toEqual([]); // no label/startMonth
  });
});

describe('applyDueCardEmis', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const seedCard = (emis: CardEmi[]) =>
    useFinanceStore.setState({
      cards: [
        {
          id: 'card_slice',
          name: 'Slice',
          network: 'VISA',
          endingWith: '0001',
          billingDay: 28,
          balance: 0,
          currentOutstanding: 0,
          dueDate: '2026-12-28T00:00:00.000Z',
          emis,
        } as CreditCard,
      ],
      transactions: [],
    });

  it('posts charges whose billing-day date has passed, idempotently', async () => {
    seedCard([emi({ startMonth: '2026-11' })]);
    jest.setSystemTime(new Date('2026-12-13T10:00:00+05:30'));

    await applyDueCardEmis('u1');
    let state = useFinanceStore.getState();
    // Nov 28 charge posted; Dec 28 not yet reached.
    expect(state.transactions).toHaveLength(1);
    expect(state.transactions[0].id).toBe('emi_emi_phone_2026-11');
    expect(state.transactions[0].category).toBe('EMI');
    expect(state.transactions[0].linkedCardId).toBe('card_slice');
    expect(state.cards[0].balance).toBe(100000);
    expect(state.cards[0].currentOutstanding).toBe(100000);

    await applyDueCardEmis('u1'); // replay — no duplicate
    state = useFinanceStore.getState();
    expect(state.transactions).toHaveLength(1);
    expect(state.cards[0].balance).toBe(100000);

    jest.setSystemTime(new Date('2026-12-29T10:00:00+05:30'));
    await applyDueCardEmis('u1');
    state = useFinanceStore.getState();
    expect(state.transactions).toHaveLength(2);
    expect(state.cards[0].balance).toBe(200000);
  });

  it('never posts past installmentsTotal', async () => {
    seedCard([emi({ startMonth: '2026-10', installmentsTotal: 2 })]);
    jest.setSystemTime(new Date('2027-03-01T10:00:00+05:30'));

    await applyDueCardEmis('u1');
    const state = useFinanceStore.getState();
    expect(state.transactions).toHaveLength(2);
    expect(state.cards[0].balance).toBe(200000);
  });
});
