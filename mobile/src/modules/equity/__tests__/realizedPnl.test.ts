import { summarizeRealized, type RealizedTrade } from '../realizedPnl';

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
