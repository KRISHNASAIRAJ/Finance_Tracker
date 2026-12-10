import { ipoStrategyVerdict, istClock } from '../rulebook';
import type { Ipo } from '../../../services/ipoFeed';
import type { IpoMarket } from '../../../services/ipoMarket';

const IPO = {
  id: 'acme',
  name: 'Acme Industries Limited',
  board: 'Mainboard',
  exchanges: ['NSE'],
  symbol: 'ACME',
  priceBand: '₹100–110',
  lotSize: 135,
  minInvestmentPaise: 1485000,
  openDate: '2026-12-08',
  closeDate: '2026-12-10',
  allotmentDate: '2026-12-11',
  listingDate: '2026-12-15',
  rhpUrl: null,
} as Ipo;

const MARKET: IpoMarket = {
  gmp: 15,
  gmpPct: 12.5,
  gmpUpdatedAt: '10-Dec 14:20',
  subscription: {
    total: 45,
    qib: 40,
    nii: 30,
    shni: 25,
    bhni: 35,
    retail: 50,
    asOf: '10th Dec 14:20',
  },
};

/** An IST instant on the closing day. */
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 10, hour, minute) - 5.5 * 3600000);

describe('istClock', () => {
  it('reads IST regardless of the device timezone', () => {
    expect(istClock(new Date('2026-12-11T20:00:00Z'))).toEqual({
      day: '2026-12-12',
      hour: 1,
      minute: 30,
    });
  });
});

describe('ipoStrategyVerdict', () => {
  it('never judges SME issues', () => {
    const sme = { ...IPO, board: 'SME' } as Ipo;
    expect(ipoStrategyVerdict(sme, MARKET, at(16)).chip).toBeNull();
  });

  it('only speaks on the closing day', () => {
    expect(ipoStrategyVerdict(IPO, MARKET, at(16)).chip).not.toBeNull();
    const otherDay = new Date(at(16).getTime() - 86400000);
    expect(ipoStrategyVerdict(IPO, MARKET, otherDay).chip).toBeNull();
  });

  it('waits before 2 PM on the last day', () => {
    const v = ipoStrategyVerdict(IPO, MARKET, at(13, 30));
    expect(v.level).toBe('wait');
    expect(v.chip).toBe('WAIT');
  });

  it('gives a preliminary read between 2 and 3 PM', () => {
    expect(ipoStrategyVerdict(IPO, MARKET, at(14, 30)).chip).toBe('ON TRACK');
    expect(ipoStrategyVerdict(IPO, { ...MARKET, gmpPct: 5 }, at(14, 30)).chip).toBe('BELOW RULE');
  });

  it('applies after 3 PM only when GMP > 10% AND QIB > 30', () => {
    expect(ipoStrategyVerdict(IPO, MARKET, at(15, 30)).level).toBe('apply');
    expect(ipoStrategyVerdict(IPO, { ...MARKET, gmpPct: 10 }, at(15, 30)).level).toBe('skip');
    expect(ipoStrategyVerdict(IPO, { ...MARKET, subscription: { ...MARKET.subscription!, qib: 30 } }, at(15, 30)).level).toBe('skip');
  });

  it('waits when the market numbers are missing', () => {
    const v = ipoStrategyVerdict(IPO, undefined, at(15, 30));
    expect(v.level).toBe('wait');
    expect(v.detail).toContain('not loaded');
  });
});
