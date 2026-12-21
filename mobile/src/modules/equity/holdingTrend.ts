/**
 * holdingTrend — one allocation bucket's holding value per day.
 *
 * The daily portfolio snapshots store the value of every allocation bucket in
 * paise (`allocation_json`), so a bucket is exactly the market value of its
 * holdings on that day. Snapshots without allocation data are skipped instead
 * of charted as zero (an old snapshot is not "no stocks").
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

/**
 * The trend of any allocation bucket ('Equity', 'Mutual Funds', …) — the
 * Mutual Funds screen must chart mutual funds, never the equity bucket.
 */
export function allocationHoldingTrend(
  snapshots: Array<{ date: string; allocation?: Record<string, number> | null }>,
  bucket: string,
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
    const value = Number(allocation[bucket]);
    byDate.set(s.date, Number.isFinite(value) ? Math.round(value) : 0);
  }

  if (liveValuePaise > 0) byDate.set(today, Math.round(liveValuePaise));

  const points = [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Start at the first day the bucket was actually held: leading zero
  // allocations (before the first purchase) are not part of "since my 1st".
  const firstHeld = points.findIndex((p) => p.value > 0);
  return firstHeld === -1 ? [] : points.slice(firstHeld);
}

/** The stock (Equity allocation) holding value per day. */
export function equityHoldingTrend(
  snapshots: Array<{ date: string; allocation?: Record<string, number> | null }>,
  liveValuePaise: number,
  today: string
): HoldingTrendPoint[] {
  return allocationHoldingTrend(snapshots, 'Equity', liveValuePaise, today);
}
