// lists types — split from the types barrel (see index.ts).

export interface BuyListItem {
  id: string
  user_id: string
  name: string
  /** paise (0 = no price) */
  price: number
  /** optional reminder/buy-by date YYYY-MM-DD */
  item_date?: string | null
  link?: string | null
  notes?: string | null
  completed: boolean
  created_at?: string
  updated_at?: string
}

export interface GroceryItem {
  id: string
  user_id: string
  name: string
  quantity: string
  /** paise (0 = no price) */
  price: number
  item_date?: string | null
  link?: string | null
  notes?: string | null
  completed: boolean
  created_at?: string
  updated_at?: string
}

// ─── Routine Essentials ────────────────────────────────────

export type RoutineStatus = 'Using' | 'Low stock' | 'Need to buy' | 'Finished'

export interface RoutineEssential {
  id: string
  user_id: string
  name: string
  category: string
  brand: string
  /** paise (0 = no price) */
  price: number
  link?: string | null
  reminder_date?: string | null
  /** local HH:mm */
  reminder_time: string
  /** 0 = no repeat cycle */
  repeat_days: number
  notes?: string | null
  status: RoutineStatus | string
  last_purchased_date?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Medications (pill reminders) ──────────────────────────
