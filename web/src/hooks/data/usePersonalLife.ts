/**
 * usePersonalLife — split from usePersonal.ts (barrel re-exports all domains).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { CareerEvent, DiaryEntry, HabitLog, SleepEntry } from '../../types'

// ─── Career events ───────────────────────────────────────

export const careerKeys = {
  all: (userId: string) => ['career_events', userId] as const,
}

export function useCareerEvents(userId: string) {
  return useQuery({
    queryKey: careerKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('career_events')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
      if (error) throw error
      return (data ?? []) as CareerEvent[]
    },
    enabled: !!userId,
  })
}

export function useUpsertCareerEvent(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<CareerEvent>; id?: string }) => {
      const payload: Partial<CareerEvent> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('career_events').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: careerKeys.all(userId) }),
  })
}

export function useDeleteCareerEvent(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('career_events').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: careerKeys.all(userId) }),
  })
}

// ─── Weekly diary ────────────────────────────────────────

export const diaryKeys = {
  all: (userId: string) => ['weekly_diary', userId] as const,
}

export function useDiaryEntries(userId: string) {
  return useQuery({
    queryKey: diaryKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('weekly_diary')
        .select('*')
        .eq('user_id', userId)
        .order('week_year', { ascending: false })
        .order('week_number', { ascending: false })
      if (error) throw error
      return (data ?? []) as DiaryEntry[]
    },
    enabled: !!userId,
  })
}

export function useUpsertDiaryEntry(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<DiaryEntry>; id?: string }) => {
      const payload: Partial<DiaryEntry> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase
        .from('weekly_diary')
        .upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: diaryKeys.all(userId) }),
  })
}

export function useDeleteDiaryEntry(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('weekly_diary').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: diaryKeys.all(userId) }),
  })
}

// ─── Sleep logs ──────────────────────────────────────────

export const sleepKeys = {
  all: (userId: string) => ['sleep_logs', userId] as const,
}

export function useSleepLogs(userId: string) {
  return useQuery({
    queryKey: sleepKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sleep_logs')
        .select('*')
        .eq('user_id', userId)
        .order('start_time', { ascending: false })
      if (error) throw error
      return (data ?? []) as SleepEntry[]
    },
    enabled: !!userId,
  })
}

export function useUpsertSleepLog(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<SleepEntry>; id?: string }) => {
      const payload: Partial<SleepEntry> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('sleep_logs').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: sleepKeys.all(userId) }),
  })
}

export function useDeleteSleepLog(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('sleep_logs').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: sleepKeys.all(userId) }),
  })
}

// ─── Habit logs ──────────────────────────────────────────

export const habitKeys = {
  all: (userId: string) => ['habit_logs', userId] as const,
}

export function useHabitLogs(userId: string) {
  return useQuery({
    queryKey: habitKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('habit_logs')
        .select('*')
        .eq('user_id', userId)
        .order('log_date', { ascending: false })
      if (error) throw error
      return (data ?? []) as HabitLog[]
    },
    enabled: !!userId,
  })
}

export function useUpsertHabitLog(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<HabitLog>; id?: string }) => {
      const payload: Partial<HabitLog> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase
        .from('habit_logs')
        .upsert(payload, { onConflict: 'user_id,log_date' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: habitKeys.all(userId) }),
  })
}
