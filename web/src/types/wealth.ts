// wealth types — split from the types barrel (see index.ts).

export type HoldingType = 'equity' | 'mf' | 'etf' | 'other'

export interface Holding {
  id: string
  user_id: string
  symbol: string
  fund_name?: string | null
  type: HoldingType
  quantity: number
  avg_buy_price: number
  current_price?: number | null
  current_value?: number | null
  prev_close?: number | null
  source: 'manual' | 'kite_sync'
  last_synced_at?: string | null
  folio_number?: string | null
  amc?: string | null
  scheme_code?: string | null
  isin?: string | null
  sip_amount?: number | null
  sip_day?: number | null
  allocation_category?: string | null
  created_at?: string
  updated_at?: string
}

export interface InvestmentGoal {
  id: string
  user_id: string
  goal_name: string
  target_amount: number
  target_date?: string | null
  current_progress: number
  linked_holding_ids?: string[] | null
  priority?: 'low' | 'medium' | 'high' | null
  notes?: string | null
  created_at?: string
  updated_at?: string
}

export interface Loan {
  id: string
  user_id: string
  name: string
  amount: number
  created_at?: string
  updated_at?: string
}

export interface FixedDeposit {
  id: string
  user_id: string
  name: string
  amount: number
  created_at?: string
  updated_at?: string
}

export interface PortfolioSnapshot {
  id: string
  user_id: string
  date: string
  total_value: number
  day_change?: number | null
  day_change_pct?: number | null
  allocation_json?: Record<string, number> | null
  created_at?: string
}

export interface PortfolioActionPlan {
  user_id: string
  content: string
  updated_at?: string
}
