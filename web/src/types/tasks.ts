// tasks types — split from the types barrel (see index.ts).

export type RecurrenceType = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly'

export interface Subtask {
  id: string
  name: string
  completed: boolean
}

export interface Task {
  id: string
  user_id: string
  title: string
  description?: string | null
  priority: 'urgent' | 'high' | 'medium' | 'low'
  due_date?: string | null
  is_completed: boolean
  completed_at?: string | null
  subtasks?: Subtask[] | null
  recurrence?: RecurrenceType | null
  created_at?: string
  updated_at?: string
}

// ─── Wealth / Equity ─────────────────────────────────────
