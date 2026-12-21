// care types — split from the types barrel (see index.ts).

export interface Medication {
  id: string
  user_id: string
  name: string
  dosage?: string | null
  /** daily dose times ["08:00","20:00"] — JSONB in DB */
  times: string[]
  notes?: string | null
  active: boolean
  created_at?: string
  updated_at?: string
}

// ─── People (keep in touch) ────────────────────────────────

export type PeopleCadence = 'weekly' | 'monthly' | 'days_45' | 'custom'

export interface Person {
  id: string
  user_id: string
  name: string
  phone?: string | null
  email?: string | null
  notes?: string | null
  cadence: PeopleCadence | string
  interval_days?: number | null
  last_contacted_at?: string | null
  next_due_at: string
  sort_order: number
  created_at?: string
  updated_at?: string
}

// ─── Vehicle service issues ────────────────────────────────
