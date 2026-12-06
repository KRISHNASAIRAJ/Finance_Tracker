/**
 * usePeopleHealth — keep-in-touch People and pill-reminder Medications.
 * Mirrors the mobile `people` and `medications` tables exactly so edits on
 * either platform show up on the other via Realtime.
 *
 * Reminders themselves are scheduled by the phone (local notifications);
 * the web shows the same schedules and lets you manage the lists.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { Medication, Person } from '../../types'

// ─── People ────────────────────────────────────────────────

export const peopleKeys = { all: (userId: string) => ['people', userId] as const }

export function usePeople(userId: string) {
  return useQuery({
    queryKey: peopleKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('people')
        .select('*')
        .eq('user_id', userId)
        .order('next_due_at', { ascending: true })
      if (error) throw error
      return (data ?? []) as Person[]
    },
    enabled: !!userId,
  })
}

function usePeopleMutations(userId: string) {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: peopleKeys.all(userId) })
  const upsert = useMutation({
    mutationFn: async ({ row, id }: { row: Partial<Person>; id?: string }) => {
      const payload: Partial<Person> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('people').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('people').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  return { upsert, remove }
}

export function useUpsertPerson(userId: string) {
  return usePeopleMutations(userId).upsert
}
export function useDeletePerson(userId: string) {
  return usePeopleMutations(userId).remove
}

/** Cadence in days — mirrors the mobile People screen. */
export function cadenceDays(cadence: string, intervalDays?: number | null): number {
  switch (cadence) {
    case 'weekly':
      return 7
    case 'monthly':
      return 30
    case 'days_45':
      return 45
    default:
      return Math.max(1, intervalDays ?? 30)
  }
}

/** Next due timestamp after a contact at `from` for the given cadence. */
export function nextDueAfter(cadence: string, intervalDays: number | null | undefined, from: Date = new Date()): string {
  const d = new Date(from)
  d.setDate(d.getDate() + cadenceDays(cadence, intervalDays))
  return d.toISOString()
}

// ─── Medications ───────────────────────────────────────────

export const medicationKeys = { all: (userId: string) => ['medications', userId] as const }

export function useMedications(userId: string) {
  return useQuery({
    queryKey: medicationKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('medications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
      if (error) throw error
      return ((data ?? []) as Medication[]).map((m) => ({
        ...m,
        times: Array.isArray(m.times) ? m.times : parseTimes(m.times),
      }))
    },
    enabled: !!userId,
  })
}

function parseTimes(raw: unknown): string[] {
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      return raw.split(',').map((t) => t.trim()).filter(Boolean)
    }
  }
  return []
}

function useMedMutations(userId: string) {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: medicationKeys.all(userId) })
  const upsert = useMutation({
    mutationFn: async ({ row, id }: { row: Partial<Medication>; id?: string }) => {
      const payload: Record<string, unknown> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('medications').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('medications').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  return { upsert, remove }
}

export function useUpsertMedication(userId: string) {
  return useMedMutations(userId).upsert
}
export function useDeleteMedication(userId: string) {
  return useMedMutations(userId).remove
}
