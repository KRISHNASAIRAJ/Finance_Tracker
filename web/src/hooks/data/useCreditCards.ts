/**
 * useCreditCards — query + mutations for credit_cards.
 */
import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import { rolledCardDueDate } from '../../lib/cardBill'
import type { CreditCard } from '../../types'

export const cardKeys = {
  all: (userId: string) => ['credit_cards', userId] as const,
}

export function useCreditCards(userId: string) {
  const query = useQuery({
    queryKey: cardKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('credit_cards')
        .select('*')
        .eq('user_id', userId)
        .order('name')
      if (error) throw error
      return (data ?? []) as CreditCard[]
    },
    enabled: !!userId,
  })
  useRollCardDueDates(userId, query.data)
  return query
}

/**
 * Roll any settled card whose due date has passed to its next billing cycle.
 * Runs once per mount (the mobile app does the same during its finance sync),
 * then refreshes the cards query.
 */
export function useRollCardDueDates(userId: string, cards: CreditCard[] | undefined) {
  const qc = useQueryClient()
  const done = useRef(false)

  useEffect(() => {
    if (done.current || !cards || cards.length === 0) return
    done.current = true
    const now = new Date()
    const updates = cards
      .map((card) => ({ id: card.id, dueDate: rolledCardDueDate(card, now) }))
      .filter((u): u is { id: string; dueDate: string } => !!u.dueDate)
    if (updates.length === 0) return
    void (async () => {
      for (const u of updates) {
        const { error } = await supabase
          .from('credit_cards')
          .update({ due_date: u.dueDate })
          .eq('id', u.id)
        if (error) throw error
      }
      await qc.invalidateQueries({ queryKey: cardKeys.all(userId) })
    })().catch(() => { /* next mount retries */ })
  }, [cards, userId, qc])
}

function useCardMutations(userId: string) {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: cardKeys.all(userId) })

  const upsert = useMutation({
    mutationFn: async ({ row, id }: { row: Partial<CreditCard>; id?: string }) => {
      const payload: Partial<CreditCard> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { data, error } = await supabase
        .from('credit_cards')
        .upsert(payload, { onConflict: 'id' })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('credit_cards').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })

  return { upsert, remove }
}

export function useCreateCard(userId: string) {
  return useCardMutations(userId).upsert
}
export function useUpdateCard(userId: string) {
  return useCardMutations(userId).upsert
}
export function useDeleteCard(userId: string) {
  return useCardMutations(userId).remove
}
