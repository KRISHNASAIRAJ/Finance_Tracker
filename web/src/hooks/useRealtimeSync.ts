/**
 * useRealtimeSync — subscribes to Postgres changes for the signed-in user's
 * tables and invalidates the matching TanStack Query caches so the web app
 * reflects mobile-app changes immediately (and vice-versa).
 *
 * Uses ONE channel with no table filter (RLS-scoped) instead of per-table
 * channels — more reliable on the free tier. Invalidations are debounced so
 * a local mutation's `onSuccess`, its realtime echo, and StrictMode's
 * double-subscribe collapse into a single refetch instead of a storm.
 *
 * Table → query-key mapping is explicit (`keysForTable`) because several
 * tables are cached under a different key than their table name
 * (e.g. `note`/`folder` → notes_v2). Unknown tables fall back to
 * `[table, userId]`, which matches the convention used by every data hook.
 */
import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { keysForTable } from '../lib/realtimeKeys'

const DEBOUNCE_MS = 250

export { keysForTable } from '../lib/realtimeKeys'

export type SyncStatus = 'live' | 'connecting' | 'error'

export function useRealtimeSync(userId: string, onStatus?: (s: SyncStatus) => void) {
  const qc = useQueryClient()
  const timer = useRef<number | null>(null)
  const pending = useRef<Set<string>>(new Set())
  const statusRef = useRef(onStatus)
  useEffect(() => {
    statusRef.current = onStatus
  }, [onStatus])

  useEffect(() => {
    if (!userId) return

    const schedule = (table?: string) => {
      if (table) pending.current.add(table)
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = null
        const tables = [...pending.current]
        pending.current.clear()
        if (tables.length === 0) {
          qc.invalidateQueries()
          return
        }
        const seen = new Set<string>()
        for (const t of tables) {
          const keys = keysForTable(t, userId)
          if (keys.length === 0) {
            // Table maps to "refresh everything" (e.g. daily_reports).
            qc.invalidateQueries()
            continue
          }
          for (const key of keys) {
            const id = JSON.stringify(key)
            if (seen.has(id)) continue
            seen.add(id)
            qc.invalidateQueries({ queryKey: key as unknown[] })
          }
        }
      }, DEBOUNCE_MS)
    }

    // Scope the topic to the user so a re-auth or StrictMode remount can never
    // leave two live channels sharing one name and delivering duplicate events.
    const channel = supabase
      .channel(`rt-meridian-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
        if (payload.table) schedule(payload.table)
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          statusRef.current?.('live')
          // One refresh on connect covers anything missed while offline.
          // Clear pending tables first so the connect sweep isn't narrowed.
          pending.current.clear()
          schedule()
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          statusRef.current?.('error')
        } else {
          statusRef.current?.('connecting')
        }
      })

    // Safety net: periodic refetch so a long-open tab never goes stale even
    // if a realtime event is dropped (free-tier socket limits).
    const interval = window.setInterval(() => schedule(), 120_000)

    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      window.clearInterval(interval)
      supabase.removeChannel(channel)
    }
  }, [userId, qc])
}
