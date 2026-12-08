/**
 * useIpos — the public IPO calendar plus the user's decision rows.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { fetchIpos, type Ipo } from '../../lib/ipoFeed'
import { fetchIpoMarket } from '../../lib/ipoMarket'

export type IpoDecisionStatus = 'applied' | 'not_interested' | 'allotted' | 'not_allotted'

export interface IpoDecisionRow {
  id: string
  user_id: string
  ipo_id: string
  ipo_name: string
  status: IpoDecisionStatus
  applied_at: string | null
  open_date: string | null
  close_date: string | null
  allotment_date: string | null
  price_band: string | null
  lot_size: number | null
  min_investment_paise: number | null
  updated_at: string
}

export const ipoKeys = {
  feed: () => ['ipo_feed'] as const,
  market: (ids: string[]) => ['ipo_market', ids] as const,
  decisions: (userId: string) => ['ipo_decisions', userId] as const,
}

export function useIpoFeed() {
  return useQuery({
    queryKey: ipoKeys.feed(),
    // Wrap it: TanStack passes a context object to queryFn, and fetchIpos's
    // first parameter is a timeout.
    queryFn: () => fetchIpos(),
    // The source updates once a day; no need to refetch on every focus.
    staleTime: 12 * 3600_000,
    retry: 1,
  })
}

/**
 * Live GMP and subscription for the calendar. Refetches whenever the page is
 * opened (mount) after the one-minute cache goes stale; failures keep the
 * previous figures.
 */
export function useIpoMarket(feed: Ipo[]) {
  return useQuery({
    queryKey: ipoKeys.market(feed.map((i) => i.id)),
    queryFn: () => fetchIpoMarket(feed),
    enabled: feed.length > 0,
    staleTime: 60_000,
    retry: 1,
  })
}

export function useIpoDecisions(userId: string) {  return useQuery({
    queryKey: ipoKeys.decisions(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ipo_decisions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as IpoDecisionRow[]
    },
    enabled: !!userId,
  })
}

function useDecisionMutations(userId: string) {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: ipoKeys.decisions(userId) })

  const save = useMutation({
    mutationFn: async ({
      ipo,
      status,
      existingId,
    }: {
      ipo: Ipo
      status: IpoDecisionStatus
      existingId?: string
    }) => {
      const now = new Date().toISOString()
      const row = {
        id: existingId ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}`),
        user_id: userId,
        ipo_id: ipo.id,
        ipo_name: ipo.name,
        board: 'Mainboard',
        open_date: ipo.openDate,
        close_date: ipo.closeDate,
        allotment_date: ipo.allotmentDate,
        price_band: ipo.priceBand,
        lot_size: ipo.lotSize,
        min_investment_paise: ipo.minInvestmentPaise,
        status,
        lots: 1,
        applied_at: status === 'applied' ? now : null,
        updated_at: now,
      }
      const { error } = await supabase.from('ipo_decisions').upsert(row, { onConflict: 'user_id,ipo_id' })
      if (error) throw error
    },
    onSuccess: invalidate,
  })

  const clear = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('ipo_decisions').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })

  return { save, clear }
}

export function useSaveIpoDecision(userId: string) {
  return useDecisionMutations(userId).save
}

export function useClearIpoDecision(userId: string) {
  return useDecisionMutations(userId).clear
}
