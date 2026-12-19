/**
 * monthlyInvestedFor — how much went into one holding, month by month.
 *
 * The backfill module carries the real purchase lots per instrument (from the
 * Trendlyne exports), keyed by the broker's display name. A holding only
 * knows its own name/symbol, so the match is fuzzy on significant tokens and
 * deliberately conservative: below the threshold nothing is shown rather than
 * attaching someone else's purchases to this holding.
 */
import { BACKFILL_MONTHLY_BY_STOCK } from './data/portfolioHistoryBackfill';

export interface MonthlyInvested {
  month: string; // YYYY-MM
  amount: number; // paise
}

const STOP = new Set([
  'fund', 'dir', 'direct', 'g', 'growth', 'reg', 'regular', 'plan', 'the',
  'india', 'etf', 'ltd', 'limited', 'index', 'option', 'scheme', 'bees',
]);

export function significantTokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, ' ')
      .replace(/[^a-z0-9 ]/g, ' ')
      .split(/\s+/)
      .filter((t) => t && !STOP.has(t) && !/^\d+$/.test(t)),
  );
}

/** Minimum share of the smaller token set that must overlap. */
export const MATCH_THRESHOLD = 0.7;

export function monthlyInvestedFor(holding: {
  name?: string;
  symbol?: string;
}): MonthlyInvested[] {
  const target = significantTokens(`${holding.name ?? ''} ${holding.symbol ?? ''}`);
  if (target.size === 0) return [];

  let bestKey: string | null = null;
  let bestScore = 0;
  for (const key of Object.keys(BACKFILL_MONTHLY_BY_STOCK)) {
    const keyTokens = significantTokens(key);
    if (keyTokens.size === 0) continue;
    let hit = 0;
    for (const t of target) if (keyTokens.has(t)) hit++;
    const score = hit / Math.min(target.size, keyTokens.size);
    if (score > bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }

  if (!bestKey || bestScore < MATCH_THRESHOLD) return [];
  return BACKFILL_MONTHLY_BY_STOCK[bestKey].map(([month, amount]) => ({ month, amount }));
}
