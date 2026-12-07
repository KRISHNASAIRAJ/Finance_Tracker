/**
 * realizedPnl — aggregation helpers for closed (realized) trades.
 *
 * Data comes from the `realized_trades` table (closed-trades import;
 * holdings/unrealized continue to come from Kite sync untouched).
 * Money is paise (BIGINT in DB), dates are `YYYY-MM-DD` sell dates.
 *
 * Realized P&L is shown as a NUMBER only (total, win rate, best/worst) —
 * never as a chart line. The trend chart on the Wealth screen plots the
 * portfolio VALUE from daily snapshots, which is how the portfolio itself
 * rose/fell; P&L is a stat, not a trajectory.
 */

export interface RealizedTrade {
  id: string;
  stock: string;
  account?: string | null;
  buyDate: string; // YYYY-MM-DD
  buyPricePaise: number;
  quantity: number;
  costPaise: number;
  sellDate: string; // YYYY-MM-DD
  sellPricePaise: number;
  profitPaise: number;
  cagrPct?: number | null;
  source?: string;
}

export interface RealizedSummary {
  totalProfitPaise: number;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  best: RealizedTrade | null;
  worst: RealizedTrade | null;
  firstSellDate: string | null;
  lastSellDate: string | null;
}

/** All-time headline numbers for the realized P&L card. */
export function summarizeRealized(trades: RealizedTrade[]): RealizedSummary {
  let total = 0;
  let wins = 0;
  let losses = 0;
  let best: RealizedTrade | null = null;
  let worst: RealizedTrade | null = null;
  let first: string | null = null;
  let last: string | null = null;
  for (const t of trades) {
    total += t.profitPaise;
    if (t.profitPaise > 0) wins++;
    else if (t.profitPaise < 0) losses++;
    if (!best || t.profitPaise > best.profitPaise) best = t;
    if (!worst || t.profitPaise < worst.profitPaise) worst = t;
    if (!first || t.sellDate < first) first = t.sellDate;
    if (!last || t.sellDate > last) last = t.sellDate;
  }
  const decided = wins + losses;
  return {
    totalProfitPaise: total,
    trades: trades.length,
    wins,
    losses,
    winRatePct: decided > 0 ? (wins / decided) * 100 : 0,
    best,
    worst,
    firstSellDate: first,
    lastSellDate: last,
  };
}
