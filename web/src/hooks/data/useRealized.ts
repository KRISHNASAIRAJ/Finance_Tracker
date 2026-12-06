/**
 * useRealized — closed (realized) trades imported from Trendlyne.
 * Read-only on web: holdings keep coming from Kite sync; this table only
 * feeds the realized P&L chart. Re-imports dedupe on the natural key.
 */
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { RealizedTrade } from '../../types'

export const realizedKeys = { all: (userId: string) => ['realized_trades', userId] as const }

export function useRealizedTrades(userId: string) {
  return useQuery({
    queryKey: realizedKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('realized_trades')
        .select('*')
        .eq('user_id', userId)
        .order('sell_date', { ascending: true })
      if (error) throw error
      return (data ?? []) as RealizedTrade[]
    },
    enabled: !!userId,
  })
}

/** Cumulative realized P&L by sell date (paise), optionally windowed with a boundary point. */
export function realizedCumulative(
  trades: RealizedTrade[],
  since?: string,
): Array<{ label: string; value: number }> {
  const sorted = [...trades].sort((a, b) => a.sell_date.localeCompare(b.sell_date))
  const totalOf = (list: RealizedTrade[]) => list.reduce((s, t) => s + t.profit_paise, 0)
  const points: Array<{ label: string; value: number }> = []
  if (since) {
    points.push({ label: 'Start', value: totalOf(sorted.filter((t) => t.sell_date < since)) })
  }
  let running = since ? totalOf(sorted.filter((t) => t.sell_date < since)) : 0
  for (const t of sorted) {
    if (since && t.sell_date < since) continue
    running += t.profit_paise
    points.push({ label: t.sell_date, value: running })
  }
  return points
}
