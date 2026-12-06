import {
  aggregateDaily,
  cumulativeSeries,
  sortedBySellDate,
  summarizeRealized,
  type RealizedTrade,
} from '../realizedPnl';

let seq = 0;
const trade = (sellDate: string, profitPaise: number, stock = 'TCS'): RealizedTrade => ({
  id: `t${++seq}`,
  stock,
  buyDate: '2025-01-01',
  buyPricePaise: 100000,
  quantity: 1,
  costPaise: 100000,
  sellDate,
  sellPricePaise: 100000 + profitPaise,
  profitPaise,
});

describe('aggregateDaily', () => {
  it('sums same-day trades and sorts by date', () => {
    const trades = [
      trade('2025-03-10', 50000),
      trade('2025-01-05', -20000),
      trade('2025-03-10', 30000),
    ];
    expect(aggregateDaily(trades)).toEqual([
      { date: '2025-01-05', profitPaise: -20000, trades: 1 },
      { date: '2025-03-10', profitPaise: 80000, trades: 2 },
    ]);
  });

  it('empty input → empty output', () => {
    expect(aggregateDaily([])).toEqual([]);
    expect(cumulativeSeries([], 'ALL')).toEqual([]);
  });
});

describe('cumulativeSeries', () => {
  const trades = [
    trade('2025-01-05', 10000),
    trade('2025-02-01', -4000),
    trade('2025-02-01', 6000),
    trade('2025-06-15', 20000),
  ];

  it('ALL: running total per sell date', () => {
    const series = cumulativeSeries(trades, 'ALL');
    expect(series.map((p) => [p.date, p.cumulativePaise])).toEqual([
      ['2025-01-05', 10000],
      ['2025-02-01', 12000],
      ['2025-06-15', 32000],
    ]);
    expect(series[1].dayProfitPaise).toBe(2000);
    expect(series[1].tradesOnDay).toBe(2);
  });

  it('windowed: prepends pre-window balance at first in-window date', () => {
    // Now = 2025-03-01 → 30d window starts 2025-01-30: only Feb+Jun points,
    // first carries the +10000 balance built before the window.
    const now = Date.UTC(2025, 2, 1);
    const series = cumulativeSeries(trades, '1M', now);
    expect(series.map((p) => [p.date, p.cumulativePaise])).toEqual([
      ['2025-02-01', 10000], // boundary: pre-window balance
      ['2025-02-01', 12000],
      ['2025-06-15', 32000],
    ]);
    expect(series[0].dayProfitPaise).toBe(0);
    expect(series[0].tradesOnDay).toBe(0);
  });

  it('windowed with no pre-window trades starts at first trade (no boundary point)', () => {
    const now = Date.UTC(2025, 5, 20); // 1M window: 2025-05-21.. → only Jun trade, balance before = 12000 ≠ 0 → boundary appears
    const series = cumulativeSeries(trades, '1M', now);
    expect(series[0]).toEqual(
      expect.objectContaining({ date: '2025-06-15', cumulativePaise: 12000, dayProfitPaise: 0 })
    );
    // Trades entirely BEFORE their own window with zero balance: plain start.
    const fresh = [trade('2026-01-01', 5000), trade('2026-01-10', 7000)];
    const freshSeries = cumulativeSeries(fresh, '1M', Date.UTC(2026, 0, 15));
    expect(freshSeries.map((p) => p.cumulativePaise)).toEqual([5000, 12000]);
  });

  it('all trades older than window → empty series', () => {
    const now = Date.UTC(2027, 0, 1);
    expect(cumulativeSeries(trades, '1M', now)).toEqual([]);
  });
});

describe('summarizeRealized', () => {
  it('totals, win rate excludes zero-profit trades, best/worst, date span', () => {
    const trades = [
      trade('2025-01-05', 10000, 'A'),
      trade('2025-02-01', -4000, 'B'),
      trade('2025-03-01', 0, 'C'),
      trade('2025-04-01', 25000, 'D'),
    ];
    const s = summarizeRealized(trades);
    expect(s.totalProfitPaise).toBe(31000);
    expect(s.trades).toBe(4);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(1);
    expect(s.winRatePct).toBeCloseTo((2 / 3) * 100, 5);
    expect(s.best?.stock).toBe('D');
    expect(s.worst?.stock).toBe('B');
    expect(s.firstSellDate).toBe('2025-01-05');
    expect(s.lastSellDate).toBe('2025-04-01');
  });

  it('empty → zeros and nulls', () => {
    const s = summarizeRealized([]);
    expect(s.totalProfitPaise).toBe(0);
    expect(s.best).toBeNull();
    expect(s.worst).toBeNull();
    expect(s.firstSellDate).toBeNull();
  });
});

describe('sortedBySellDate', () => {
  it('sorts ascending without mutating input', () => {
    const trades = [trade('2025-06-01', 1), trade('2025-01-01', 2)];
    const sorted = sortedBySellDate(trades);
    expect(sorted.map((t) => t.sellDate)).toEqual(['2025-01-01', '2025-06-01']);
    expect(trades[0].sellDate).toBe('2025-06-01');
  });
});
