/**
 * useLists — Buy List, Grocery List and Routine Essentials.
 * Same tables the mobile app syncs (buy_list_items, grocery_items,
 * routine_essentials); all money in paise, reminder dates are IST days.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { BuyListItem, GroceryItem, RoutineEssential } from '../../types'

function useCrud<T extends { id: string }>(userId: string, table: string, key: string) {
  const qc = useQueryClient()
  const queryKey = [key, userId] as const
  const invalidate = () => qc.invalidateQueries({ queryKey })
  return {
    queryKey,
    invalidate,
    upsert: useMutation({
      mutationFn: async ({ row, id }: { row: Partial<T>; id?: string }) => {
        const payload: Partial<T> & { user_id?: string } = { ...row, user_id: userId }
        if (id) payload.id = id
        const { error } = await supabase.from(table).upsert(payload, { onConflict: 'id' })
        if (error) throw error
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const { error } = await supabase.from(table).delete().eq('id', id)
        if (error) throw error
      },
      onSuccess: invalidate,
    }),
  }
}

function useListQuery<T>(userId: string, table: string, key: string, orderCol: string) {
  return useQuery({
    queryKey: [key, userId] as const,
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .eq('user_id', userId)
        .order(orderCol, { ascending: false })
      if (error) throw error
      return (data ?? []) as T[]
    },
    enabled: !!userId,
  })
}

// ─── Buy List ──────────────────────────────────────────────

export const buyKeys = { all: (userId: string) => ['buy_list_items', userId] as const }

export function useBuyList(userId: string) {
  return useListQuery<BuyListItem>(userId, 'buy_list_items', 'buy_list_items', 'created_at')
}
export function useUpsertBuyItem(userId: string) {
  return useCrud<BuyListItem>(userId, 'buy_list_items', 'buy_list_items').upsert
}
export function useDeleteBuyItem(userId: string) {
  return useCrud<BuyListItem>(userId, 'buy_list_items', 'buy_list_items').remove
}

// ─── Grocery List ──────────────────────────────────────────

export const groceryKeys = { all: (userId: string) => ['grocery_items', userId] as const }

export function useGroceryList(userId: string) {
  return useListQuery<GroceryItem>(userId, 'grocery_items', 'grocery_items', 'created_at')
}
export function useUpsertGroceryItem(userId: string) {
  return useCrud<GroceryItem>(userId, 'grocery_items', 'grocery_items').upsert
}
export function useDeleteGroceryItem(userId: string) {
  return useCrud<GroceryItem>(userId, 'grocery_items', 'grocery_items').remove
}

// ─── Routine Essentials ────────────────────────────────────

export const essentialKeys = { all: (userId: string) => ['routine_essentials', userId] as const }

export const ROUTINE_CATEGORIES = ['Personal Care', 'Home', 'Health', 'Other'] as const
export const ROUTINE_STATUSES = ['Using', 'Low stock', 'Need to buy', 'Finished'] as const

export function useEssentials(userId: string) {
  return useListQuery<RoutineEssential>(userId, 'routine_essentials', 'routine_essentials', 'created_at')
}
export function useUpsertEssential(userId: string) {
  return useCrud<RoutineEssential>(userId, 'routine_essentials', 'routine_essentials').upsert
}
export function useDeleteEssential(userId: string) {
  return useCrud<RoutineEssential>(userId, 'routine_essentials', 'routine_essentials').remove
}
