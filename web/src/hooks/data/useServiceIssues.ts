/**
 * useServiceIssues — vehicle_service_issues (issues to report at next service).
 * Deliberately not a financial event: no transactions row, mirrors mobile.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { ServiceIssue } from '../../types'

export const issueKeys = { all: (userId: string) => ['vehicle_service_issues', userId] as const }

export function useServiceIssues(userId: string) {
  return useQuery({
    queryKey: issueKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vehicle_service_issues')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data ?? []) as ServiceIssue[]
    },
    enabled: !!userId,
  })
}

function useIssueMutations(userId: string) {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: issueKeys.all(userId) })
  const upsert = useMutation({
    mutationFn: async ({ row, id }: { row: Partial<ServiceIssue>; id?: string }) => {
      const payload: Partial<ServiceIssue> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('vehicle_service_issues').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('vehicle_service_issues').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: invalidate,
  })
  return { upsert, remove }
}

export function useUpsertServiceIssue(userId: string) {
  return useIssueMutations(userId).upsert
}
export function useDeleteServiceIssue(userId: string) {
  return useIssueMutations(userId).remove
}
