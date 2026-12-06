// life types — split from the types barrel (see index.ts).

export type CareerEventType = 'up' | 'down' | 'balance'

export interface CareerEvent {
  id: string
  user_id: string
  name: string
  date: string
  type: CareerEventType
  notes?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Diary ───────────────────────────────────────────────

export interface DiaryEntry {
  id: string
  user_id: string
  week_year: number
  week_number: number
  content: string
  created_at?: string
  updated_at?: string
}

// ─── Sleep ────────────────────────────────────────────────

export interface SleepEntry {
  id: string
  user_id: string
  start_time: string
  end_time: string
  quality?: number | null
  mood?: string | null
  interruptions: number
  notes?: string | null
  source: 'manual' | 'auto' | 'auto-motion'
  created_at?: string
  updated_at?: string
}

// ─── Habits ────────────────────────────────────────────────

export interface HabitLog {
  id: string
  user_id: string
  /** IST calendar day key YYYY-MM-DD */
  log_date: string
  /** JSON string array of ticked habit keys */
  habits: string
  notes?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Offers ────────────────────────────────────────────────

export interface Offer {
  id: string
  user_id: string
  title: string
  merchant?: string | null
  category?: string | null
  coupon_code?: string | null
  discount_value?: string | null
  min_spend_paise?: number | null
  /** expiry date, IST day — YYYY-MM-DD */
  expires_on: string
  notes?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Buy / Grocery lists ───────────────────────────────────
