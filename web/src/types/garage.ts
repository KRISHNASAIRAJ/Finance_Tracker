// garage types — split from the types barrel (see index.ts).

export interface Vehicle {
  id: string
  user_id: string
  name: string
  make?: string | null
  model?: string | null
  year?: number | null
  created_at?: string
  updated_at?: string
}

export interface FuelFill {
  id: string
  user_id: string
  vehicle: string
  date: string
  amount: number
  liters: number
  price_per_liter: number
  odometer: number
  station?: string | null
  note?: string | null
  /** How it was paid: 'cash' | 'upi' | 'card' | 'hp_pay'. */
  payment_mode?: string | null
  created_at?: string
  updated_at?: string
}

export interface MaintenanceLog {
  id: string
  user_id: string
  vehicle: string
  date: string
  amount: number
  service_type: string
  odometer?: number | null
  notes?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Tasks ───────────────────────────────────────────────
