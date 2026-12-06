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

export interface DailyReportSection {
  title: string
  body: string
}

export interface DailyReportContent {
  headline: string
  summary: string
  sections: DailyReportSection[]
  disclaimer: string
}

export interface DailyReport {
  id: string
  reportDate: string
  mode: 'evening' | 'morning'
  content: DailyReportContent
}

// ─── Personal ────────────────────────────────────────────

export interface Goal2026 {
  id: string
  user_id: string
  title: string
  is_completed: boolean
  created_at?: string
  updated_at?: string
}

export interface Note {
  id: string
  user_id: string
  title: string
  content?: string | null
  folder?: string | null
  pinned?: boolean | null
  deleted_at?: string | null
  created_at?: string
  updated_at?: string
}

export interface Recipe {
  id: string
  user_id: string
  title: string
  prep_time?: number | null
  calories?: number | null
  ingredients?: string | null
  steps?: string | null
  created_at?: string
  updated_at?: string
}

export interface DietPlanEntry {
  id: string
  user_id: string
  day: string
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  meal_name: string
  description?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Meals ───────────────────────────────────────────────

export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner'

export interface MealFoodItem {
  name: string
  quantity: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

export interface MealLogEntry {
  id: string
  user_id: string
  date: string
  meal_type: MealType
  items: MealFoodItem[]
  notes?: string | null
  created_at?: string
  updated_at?: string
}

export interface WeightEntry {
  id: string
  user_id: string
  date: string
  weight_kg: number
  notes?: string | null
  created_at?: string
  updated_at?: string
}

// ─── Career ──────────────────────────────────────────────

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
