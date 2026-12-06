/**
 * useNotesV2 — the mobile NotesV2 tables (`note`, `folder`).
 *
 * The mobile app uses these when the `notes_v2` feature flag is on; the
 * legacy `notes` table keeps serving the old Personal Notes screen. The web
 * Notes page picks v2 automatically when v2 rows exist, so both platforms
 * converge on the same store instead of silently diverging.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { NoteFolderRow, NoteRowV2 } from '../../types'

export const notesV2Keys = {
  notes: (userId: string) => ['notes_v2', userId] as const,
  folders: (userId: string) => ['note_folders', userId] as const,
}

export function useNotesV2(userId: string) {
  return useQuery({
    queryKey: notesV2Keys.notes(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('note')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as NoteRowV2[]
    },
    enabled: !!userId,
  })
}

export function useNoteFolders(userId: string) {
  return useQuery({
    queryKey: notesV2Keys.folders(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('folder')
        .select('*')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .order('sort', { ascending: true })
      if (error) throw error
      return (data ?? []) as NoteFolderRow[]
    },
    enabled: !!userId,
  })
}

export function useUpsertNoteV2(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<NoteRowV2>; id?: string }) => {
      const payload: Record<string, unknown> = { ...row, user_id: userId, updated_at: new Date().toISOString() }
      if (id) payload.id = id
      if (!payload.id) payload.id = crypto.randomUUID()
      const { error } = await supabase.from('note').upsert(payload, { onConflict: 'id' })
      if (error) throw error
      return payload.id as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: notesV2Keys.notes(userId) }),
  })
}

export function useDeleteNoteV2(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('note').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: notesV2Keys.notes(userId) }),
  })
}

export function useCreateFolder(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase
        .from('folder')
        .insert({ user_id: userId, name, sort: 0 })
        .select()
        .single()
      if (error) throw error
      return data as NoteFolderRow
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: notesV2Keys.folders(userId) }),
  })
}
