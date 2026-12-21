/**
 * holdingTrend (web) — the stock (Equity allocation) holding value per day.
 *
 * Mirrors mobile/src/modules/equity/holdingTrend.ts: the daily snapshots store
 * each allocation bucket in paise, so the Equity bucket is the market value of
 * the stock holdings that day. Snapshots without allocation data are skipped
 * (unknown, not zero) and today's live value replaces a same-date snapshot.
 */

export interface HoldingTrendPoint {
  /** YYYY-MM-DD */
  date: string
  /** Holding market value in paise. */
  value: number
}

export function equityHoldingTrend(
  snapshots: Array<{ date: string; allocation_json?: Record<string, number> | null }>,
  liveValuePaise: number,
  today: string
): HoldingTrendPoint[] {
  const byDate = new Map<string, number>()
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date))

  for (const s of sorted) {
    const allocation = s.allocation_json ?? {}
    if (Object.keys(allocation).length === 0) continue
    const equity = Number(allocation.Equity)
    byDate.set(s.date, Number.isFinite(equity) ? Math.round(equity) : 0)
  }

  if (liveValuePaise > 0) byDate.set(today, Math.round(liveValuePaise))

  const points = [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date))

  // Start at the first day a stock was actually held.
  const firstHeld = points.findIndex((p) => p.value > 0)
  return firstHeld === -1 ? [] : points.slice(firstHeld)
}
