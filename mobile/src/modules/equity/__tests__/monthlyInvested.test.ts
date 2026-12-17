/**
 * monthlyInvestedFor — per-holding monthly invested graph, matched against
 * the real purchase lots in the bundled backfill.
 */
import { monthlyInvestedFor, significantTokens, MATCH_THRESHOLD } from '../monthlyInvested';
import { BACKFILL_MONTHLY_BY_STOCK } from '../data/portfolioHistoryBackfill';

describe('significantTokens', () => {
  it('drops plan words and punctuation', () => {
    expect([...significantTokens('HDFC Mid Cap Fund - Dir - G')]).toEqual(['hdfc', 'mid', 'cap']);
  });
});

describe('monthlyInvestedFor', () => {
  it('matches a mutual fund to its own scheme by significant tokens', () => {
    const rows = monthlyInvestedFor({ name: 'HDFC Mid Cap Fund - Direct Plan - Growth' });
    expect(rows.length).toBeGreaterThan(0);
    const key = Object.keys(BACKFILL_MONTHLY_BY_STOCK).find((k) => /HDFC Mid Cap/.test(k));
    expect(key).toBeDefined();
    expect(rows).toEqual(
      BACKFILL_MONTHLY_BY_STOCK[key!].map(([month, amount]) => ({ month, amount })),
    );
  });

  it('matches an equity by its display name', () => {
    const rows = monthlyInvestedFor({ name: 'Reliance Industries', symbol: 'RELIANCE' });
    expect(rows.length).toBeGreaterThan(0);
  });

  it('returns nothing when the overlap is below the threshold', () => {
    expect(MATCH_THRESHOLD).toBeGreaterThan(0.5);
    expect(monthlyInvestedFor({ name: 'Totally Unknown Instrument', symbol: 'ZZZ' })).toEqual([]);
  });
});
