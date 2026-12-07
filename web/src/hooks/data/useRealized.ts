/**
 * useRealized — closed (realized) trades imported from the phone.
 * Read-only on web: holdings keep coming from Kite sync; this table only
 * feeds the realized P&L numbers (shown as a number, never a chart).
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
