/**
 * realtimeKeys — pure table → TanStack query-key mapping for realtime sync.
 * Kept free of Supabase imports so it can be unit-tested without env vars.
 * Several tables are cached under a different key than their table name
 * (e.g. `note`/`folder` → notes_v2); unknown tables fall back to
 * `[table, userId]`, the convention used by every data hook.
 */
export function keysForTable(table: string, userId: string): Array<readonly unknown[]> {
  switch (table) {
    case 'note':
    case 'note_tag':
    case 'note_link':
    case 'tag':
    case 'attachment':
      return [['notes_v2', userId]]
    case 'folder':
      return [
        ['note_folders', userId],
        ['notes_v2', userId],
      ]
    case 'daily_reports':
      // No persistent query — DailyReportPage fetches a fresh report; a
      // broad invalidate is the safe refresh (signalled by an empty list).
      return []
    default:
      return [[table, userId]]
  }
}
