// misc types — split from the types barrel (see index.ts).

export interface ServiceIssue {
  id: string
  user_id: string
  vehicle: string
  title: string
  notes: string
  severity: 'low' | 'medium' | 'high' | string
  status: 'open' | 'fixed' | string
  odometer_km?: number | null
  created_at?: string
  fixed_at?: string | null
  updated_at?: string
}

// ─── Realized (closed) trades — Trendlyne import ───────────

export interface RealizedTrade {
  id: string
  user_id: string
  stock: string
  account?: string | null
  buy_date: string
  /** per-unit price × 100 */
  buy_price_paise: number
  quantity: number
  /** total buy cost × 100 */
  cost_paise: number
  sell_date: string
  /** per-unit price × 100 */
  sell_price_paise: number
  /** realized P&L × 100 (may be negative) */
  profit_paise: number
  cagr_pct?: number | null
  source: string
  created_at?: string
  updated_at?: string
}

// ─── Notes v2 (mobile NotesV2 tables) ──────────────────────

export interface NoteFolderRow {
  id: string
  user_id: string
  name: string
  color?: string | null
  sort: number
  deleted_at?: string | null
  created_at?: string
  updated_at?: string
}

export interface NoteRowV2 {
  id: string
  user_id: string
  title: string
  body_md: string
  folder_id?: string | null
  pinned: boolean
  pinned_at?: string | null
  locked: boolean
  cipher_blob?: string | null
  version: number
  deleted_at?: string | null
  created_at?: string
  updated_at?: string
}
