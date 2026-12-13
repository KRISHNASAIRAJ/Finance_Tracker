/**
 * Entity types — mirrors the Supabase schema (columns snake_case in DB,
 * camelCase here). All monetary amounts in paise (integers).
 */

// ─── Shared ──────────────────────────────────────────────

export type TxnType =
  | 'expense'
  | 'income'
  | 'credit_card_bill'
  | 'lent'
  | 'borrowed'
  | 'fixed_expense'
  | 'fuel_purchase'
  | 'vehicle_service'
  | 'portfolio_buy'
  | 'portfolio_sell'

export interface Transaction {
  id: string
  user_id: string
  type: TxnType
  amount: number
  currency: string
  date: string
  category: string
  notes?: string | null
  source: 'manual' | 'kite_sync'
  payment_mode?: string | null
  linked_account_id?: string | null
  linked_card_id?: string | null
  linked_vehicle_id?: string | null
  linked_holding_id?: string | null
  created_at?: string
  updated_at?: string
}

export type PaymentMode = 'upi' | 'card' | 'cash' | 'bank'

export interface UserSettings {
  user_id: string
  monthly_budget: number
  updated_at?: string
}

export interface CategoryBudget {
  id: string
  user_id: string
  category: string
  amount_paise: number
  created_at?: string
  updated_at?: string
}

// ─── Finance ─────────────────────────────────────────────

export interface CreditCard {
  id: string
  user_id: string
  name: string
  network: 'VISA' | 'Mastercard' | 'RuPay' | 'Amex'
  ending_with: string
  billing_day: number
  balance: number
  due_date: string
  bank?: string | null
  card_limit?: number | null
  current_outstanding?: number | null
  bill_amount?: number | null
  paid_amount?: number | null
  annual_charge?: number | null
  annual_charge_date?: string | null
  is_ltf?: boolean | null
  /** Reward points collected on the card (see lib/cardRewards.ts) */
  points?: number | null
  created_at?: string
  updated_at?: string
}

export interface BankAccount {
  id: string
  user_id: string
  title: string
  amount: number
  created_at?: string
  updated_at?: string
}

/** A wallet balance (Amazon Pay, PayPal, PhonePe, ...). */
export interface Wallet {
  id: string
  user_id: string
  name: string
  amount: number
  created_at?: string
  updated_at?: string
}

export interface Receivable {
  id: string
  user_id: string
  person_name: string
  amount: number
  due_date: string
  note?: string | null
  type: 'lent' | 'borrowed'
  status?: 'pending' | 'partial' | 'paid' | null
  paid_amount?: number | null
  /** Paise deducted via -% actions; informational, NOT included in amount. */
  cashback?: number | null
  created_at?: string
  updated_at?: string
}

export interface FixedExpense {
  id: string
  user_id: string
  name: string
  amount: number
  billing_day: number
  category: string
  last_paid_month?: string | null
  due_date: string
  /** ISO start date for not-yet-started expenses (mobile startsOn). */
  starts_on?: string | null
  linked_account_id?: string | null
  linked_card_id?: string | null
  created_at?: string
  updated_at?: string
}

export interface ExpectedIncome {
  id: string
  user_id: string
  name: string
  amount: number
  notes?: string | null
  date: string
  created_at?: string
  updated_at?: string
}

export interface PayzappLoad {
  id: string
  user_id: string
  amount: number
  date: string
  created_at?: string
}

// ─── Garage ──────────────────────────────────────────────
