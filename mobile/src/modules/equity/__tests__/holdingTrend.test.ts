import { allocationHoldingTrend, equityHoldingTrend } from '../holdingTrend';

const snap = (date: string, allocation: Record<string, number> | null) => ({
  date,
  allocation,
});

describe('allocationHoldingTrend', () => {
  it('charts the requested bucket, not always equity', () => {
    // The Mutual Funds screen used to show the equity bucket.
    const points = allocationHoldingTrend(
      [
        snap('2026-01-01', { Equity: 100, 'Mutual Funds': 500 }),
        snap('2026-01-02', { Equity: 200, 'Mutual Funds': 900 }),
      ],
      'Mutual Funds',
      0,
      '2026-01-03'
    );
    expect(points).toEqual([
      { date: '2026-01-01', value: 500 },
      { date: '2026-01-02', value: 900 },
    ]);
  });
});

describe('equityHoldingTrend', () => {
  it('charts only the Equity bucket, oldest first', () => {
    const points = equityHoldingTrend(
      [
        snap('2026-01-03', { Equity: 30000, 'Mutual Funds': 90000 }),
        snap('2026-01-01', { Equity: 10000, 'Mutual Funds': 90000 }),
        snap('2026-01-02', { Equity: 20000, 'Mutual Funds': 90000 }),
      ],
      0,
      '2026-01-04'
    );
    expect(points).toEqual([
      { date: '2026-01-01', value: 10000 },
      { date: '2026-01-02', value: 20000 },
      { date: '2026-01-03', value: 30000 },
    ]);
  });

  it('trims leading zero days so the chart starts at the first stock', () => {
    const points = equityHoldingTrend(
      [
        snap('2026-01-01', { Equity: 0, 'Mutual Funds': 5000 }),
        snap('2026-01-02', { Equity: 0 }),
        snap('2026-01-03', { Equity: 15000 }),
        snap('2026-01-04', { Equity: 12000 }),
      ],
      0,
      '2026-01-05'
    );
    expect(points.map((p) => p.date)).toEqual(['2026-01-03', '2026-01-04']);
    // A later zero (sold out) is real data and stays.
    expect(
      equityHoldingTrend([snap('2026-01-01', { Equity: 5000 }), snap('2026-01-02', { Equity: 0 })], 0, '2026-01-03')
    ).toEqual([
      { date: '2026-01-01', value: 5000 },
      { date: '2026-01-02', value: 0 },
    ]);
  });

  it('skips snapshots with no allocation instead of treating them as zero', () => {
    const points = equityHoldingTrend(
      [snap('2026-01-01', null), snap('2026-01-02', {}), snap('2026-01-03', { Equity: 100 })],
      0,
      '2026-01-04'
    );
    expect(points).toEqual([{ date: '2026-01-03', value: 100 }]);
  });

  it("uses today's live value, replacing a same-date snapshot", () => {
    const points = equityHoldingTrend(
      [snap('2026-01-01', { Equity: 100 }), snap('2026-01-02', { Equity: 200 })],
      250,
      '2026-01-02'
    );
    expect(points).toEqual([
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 250 },
    ]);
  });

  it('returns nothing when there was never a stock holding', () => {
    expect(equityHoldingTrend([snap('2026-01-01', { 'Mutual Funds': 100 })], 0, '2026-01-02')).toEqual([]);
    expect(equityHoldingTrend([], 0, '2026-01-02')).toEqual([]);
  });
});
