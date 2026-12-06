/**
 * usePersonalMeals — split from usePersonal.ts (barrel re-exports all domains).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'
import type { MealLogEntry, Recipe, WeightEntry } from '../../types'

// ─── Recipes ─────────────────────────────────────────────

export const recipeKeys = {
  all: (userId: string) => ['recipes', userId] as const,
}

export function useRecipes(userId: string) {
  return useQuery({
    queryKey: recipeKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('user_id', userId)
        .order('title')
      if (error) throw error
      return (data ?? []) as Recipe[]
    },
    enabled: !!userId,
  })
}

export function useUpsertRecipe(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<Recipe>; id?: string }) => {
      const payload: Partial<Recipe> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('recipes').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: recipeKeys.all(userId) }),
  })
}

export function useDeleteRecipe(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('recipes').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: recipeKeys.all(userId) }),
  })
}

// ─── Diet plans ──────────────────────────────────────────

export const dietKeys = {
  all: (userId: string) => ['diet_plans', userId] as const,
}

export function useDietPlans(userId: string) {
  return useQuery({
    queryKey: dietKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('diet_plans')
        .select('*')
        .eq('user_id', userId)
        .order('day')
      if (error) throw error
      return (data ?? []) as Array<{ id: string; day: string; meal_type: string; meal_name: string }>
    },
    enabled: !!userId,
  })
}

export function useUpdateDietPlan(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      day,
      mealType,
      mealName,
    }: {
      day: string
      mealType: string
      mealName: string
    }) => {
      // delete existing entry for this day+slot, then insert new one
      await supabase.from('diet_plans').delete().eq('user_id', userId).eq('day', day).eq('meal_type', mealType)
      const { error } = await supabase.from('diet_plans').insert({
        user_id: userId,
        day,
        meal_type: mealType,
        meal_name: mealName,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: dietKeys.all(userId) }),
  })
}

// ─── Meal logs ───────────────────────────────────────────

export const mealLogKeys = {
  all: (userId: string) => ['meal_logs', userId] as const,
}

export function useMealLogs(userId: string) {
  return useQuery({
    queryKey: mealLogKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('meal_logs')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
      if (error) throw error
      return (data ?? []) as MealLogEntry[]
    },
    enabled: !!userId,
  })
}

export function useUpsertMealLog(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<MealLogEntry>; id?: string }) => {
      const payload: Partial<MealLogEntry> = { ...row, user_id: userId }
      if (id) payload.id = id
      if (payload.items) payload.items = JSON.stringify(payload.items) as unknown as MealLogEntry['items']
      const { error } = await supabase.from('meal_logs').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: mealLogKeys.all(userId) }),
  })
}

export function useDeleteMealLog(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('meal_logs').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: mealLogKeys.all(userId) }),
  })
}

// ─── Weight logs ─────────────────────────────────────────

export const weightKeys = {
  all: (userId: string) => ['weight_logs', userId] as const,
}

export function useWeightLogs(userId: string) {
  return useQuery({
    queryKey: weightKeys.all(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('weight_logs')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: true })
      if (error) throw error
      return (data ?? []) as WeightEntry[]
    },
    enabled: !!userId,
  })
}

export function useUpsertWeight(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ row, id }: { row: Partial<WeightEntry>; id?: string }) => {
      const payload: Partial<WeightEntry> = { ...row, user_id: userId }
      if (id) payload.id = id
      const { error } = await supabase.from('weight_logs').upsert(payload, { onConflict: 'id' })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: weightKeys.all(userId) }),
  })
}

export function useDeleteWeight(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('weight_logs').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: weightKeys.all(userId) }),
  })
}
