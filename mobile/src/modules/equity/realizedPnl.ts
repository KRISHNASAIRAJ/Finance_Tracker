/**
 * realizedPnl — aggregation helpers for closed (realized) trades.
 *
 * Data comes from the `realized_trades` table (Trendlyne P&L Statement
 * import; holdings/unrealized continue to come from Kite sync untouched).
 * Money is paise (BIGINT in DB), dates are `YYYY-MM-DD` sell dates.
 *
 * The Wealth chart plots CUMULATIVE realized P&L by sell date, so the curve
 * reads like a bank balance of trading profit/loss over time. Ranges filter
 * the visible window but the cumulative value stays honest: when a window
 * starts mid-history, the first plotted point carries the balance built up
 * before the window (`cumulativeSeries` prepends it).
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

export type RealizedRange = '1M' | '3M' | '1Y' | 'ALL';

export const REALIZED_RANGES: RealizedRange[] = ['1M', '3M', '1Y', 'ALL'];

export interface DailyRealized {
  date: string; // YYYY-MM-DD (sell date)
  profitPaise: number;
  trades: number;
}

export interface RealizedPoint {
  date: string;
  cumulativePaise: number;
  /** Profit booked on that exact date only (0 for the prepended boundary point). */
  dayProfitPaise: number;
  tradesOnDay: number;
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

const DAY_MS = 86400000;

function parseDay(date: string): number {
  // YYYY-MM-DD → UTC midnight ms (dates are IST trading days; UTC parse of
  // the bare date is consistent for ordering/differences).
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

/** Trades sorted by sell date (stable for same-day order). */
export function sortedBySellDate(trades: RealizedTrade[]): RealizedTrade[] {
  return [...trades].sort((a, b) => parseDay(a.sellDate) - parseDay(b.sellDate));
}

/** Sum realized profit per sell date. */
export function aggregateDaily(trades: RealizedTrade[]): DailyRealized[] {
  const byDay = new Map<string, DailyRealized>();
  for (const t of trades) {
    const row = byDay.get(t.sellDate);
    if (row) {
      row.profitPaise += t.profitPaise;
      row.trades += 1;
    } else {
      byDay.set(t.sellDate, { date: t.sellDate, profitPaise: t.profitPaise, trades: 1 });
    }
  }
  return [...byDay.values()].sort((a, b) => parseDay(a.date) - parseDay(b.date));
}

/**
 * Cumulative realized P&L series for a range window.
 *
 * - ALL: one point per sell date, running total.
 * - 1M/3M/1Y: points inside the window; if trades exist before the window,
 *   a boundary point at the first in-window date carries the pre-window
 *   balance so the curve doesn't falsely restart at zero.
 * Returns [] when there are no trades in the window.
 */
export function cumulativeSeries(
  trades: RealizedTrade[],
  range: RealizedRange,
  now: number = Date.now()
): RealizedPoint[] {
  const daily = aggregateDaily(trades);
  if (daily.length === 0) return [];

  const days = range === '1M' ? 30 : range === '3M' ? 90 : range === '1Y' ? 365 : null;
  const cutoff = days === null ? null : now - days * DAY_MS;

  const points: RealizedPoint[] = [];
  let cumulative = 0;
  for (const day of daily) {
    const before = cumulative;
    cumulative += day.profitPaise;
    if (cutoff !== null && parseDay(day.date) < cutoff) continue;
    if (cutoff !== null && points.length === 0 && before !== 0) {
      // Pre-window balance anchored at this first in-window date.
      points.push({ date: day.date, cumulativePaise: before, dayProfitPaise: 0, tradesOnDay: 0 });
    }
    points.push({
      date: day.date,
      cumulativePaise: cumulative,
      dayProfitPaise: day.profitPaise,
      tradesOnDay: day.trades,
    });
  }
  return points;
}

/** All-time (or windowed-by-range? all-time) headline numbers for the card. */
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
