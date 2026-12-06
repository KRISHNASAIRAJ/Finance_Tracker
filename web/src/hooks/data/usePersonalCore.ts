/**
 * usePersonalCore — split from usePersonal.ts (barrel re-exports all domains).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { Goal2026, Note } from '../../types'

// ─── Goals 2026 ──────────────────────────────────────────

export const goalKeys = {
  all: (userId: string) => ['goals', userId] as const,
}

export function useGoals2026(userId: string) {
  return useQuery({
    queryKey: goalKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('goals')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as Goal2026[]
    },
    enabled: !!userId,
  })
}

export function useUpsertGoal2026(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<Goal2026>; id?: string }) => {
      const payload: Partial<Goal2026> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('goals').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: goalKeys.all(userId) }),
  })
}

export function useDeleteGoal2026(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('goals').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: goalKeys.all(userId) }),
  })
}

// ─── Notes ───────────────────────────────────────────────

export const noteKeys = {
  all: (userId: string) => ['notes', userId] as const,
}

export function useNotes(userId: string) {
  return useQuery({
    queryKey: noteKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notes')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as Note[]
    },
    enabled: !!userId,
  })
}

export function useUpsertNote(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<Note>; id?: string }) => {
      const payload: Partial<Note> = { ...row, user_id: userId }
      const rowId = id ?? row.id ?? crypto.randomUUID()
      payload.id = rowId
      const { error } = await supabase.from('notes').upsert(payload, { onConflict: 'id' })
      if (error) throw error
      return rowId
    },
    onSuccess: (rowId) => {
      qc.invalidateQueries({ queryKey: noteKeys.all(userId) })
      return rowId
    },
  })
}

export function useDeleteNote(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('notes').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: noteKeys.all(userId) }),
  })
}
