/**
 * holdingTrend — the stock (Equity allocation) holding value per day.
 *
 * The daily portfolio snapshots store the value of every allocation bucket in
 * paise (`allocation_json`), so the Equity bucket is exactly the market value
 * of the stock holdings on that day. Snapshots without allocation data are
 * skipped instead of charted as zero (an old snapshot is not "no stocks").
 *
 * Today's live value replaces the snapshot point for the same date, so the
 * chart always ends at "now" rather than at last night's 8:30 PM snapshot.
 */

export interface HoldingTrendPoint {
  /** YYYY-MM-DD */
  date: string;
  /** Holding market value in paise. */
  value: number;
}

export function equityHoldingTrend(
  snapshots: Array<{ date: string; allocation?: Record<string, number> | null }>,
  liveValuePaise: number,
  today: string
): HoldingTrendPoint[] {
  const byDate = new Map<string, number>();
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));

  for (const s of sorted) {
    const allocation = s.allocation ?? {};
    // No allocation at all means the snapshot predates per-category values —
    // unknown, not zero.
    if (Object.keys(allocation).length === 0) continue;
    const equity = Number(allocation.Equity);
    byDate.set(s.date, Number.isFinite(equity) ? Math.round(equity) : 0);
  }

  if (liveValuePaise > 0) byDate.set(today, Math.round(liveValuePaise));

  const points = [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Start at the first day a stock was actually held: leading zero allocations
  // (before the first purchase) are not part of "since my 1st stock".
  const firstHeld = points.findIndex((p) => p.value > 0);
  return firstHeld === -1 ? [] : points.slice(firstHeld);
}
