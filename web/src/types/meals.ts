// meals types — split from the types barrel (see index.ts).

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
