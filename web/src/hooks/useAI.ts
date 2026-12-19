/**
 * useAI — Groq-backed edge function calls (same functions as mobile).
 * All AI calls go through Supabase edge functions; never direct to Groq.
 */
import { useMutation } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

export function useAskCardTnC() {
  return useMutation({
    mutationFn: async ({ cardId, question }: { cardId: string; question: string }) => {
      const { data, error } = await supabase.functions.invoke('ai-tnc-query', {
        body: { cardId, question },
      })
      if (error) throw error
      return data as { answer?: string; disclaimer?: string }
    },
  })
}

export function usePortfolioRecommend() {
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('ai-portfolio-recommend', {
        body: {},
      })
      if (error) throw error
      return data as { recommendation?: string; disclaimer?: string }
    },
  })
}

export function useAnalyzeMealText() {
  return useMutation({
    mutationFn: async ({ text }: { text: string }) => {
      const { data, error } = await supabase.functions.invoke('ai-meal-log', {
        body: { text },
      })
      if (error) throw error
      return data as {
        items?: Array<{ name: string; quantity: string; calories: number; protein: number; carbs: number; fat: number }>
        note?: string
        disclaimer?: string
      }
    },
  })
}

export interface ProposedMealChange {
  type: 'add' | 'modify' | 'delete'
  entryId?: string
  mealType?: 'breakfast' | 'lunch' | 'snack' | 'dinner'
  reason: string
  items: Array<{ name: string; quantity: string; calories: number; protein: number; carbs: number; fat: number }>
}

export interface MealManageResult {
  message: string
  proposedChanges: ProposedMealChange[]
  hasQuestions: boolean
  isComplete: boolean
  error?: string
}

/** Conversational meal-log management (mobile MealChat parity): the AI
 * proposes structured changes; the page reviews and only then applies them. */
export function useMealManage() {
  return useMutation({
    mutationFn: async ({
      text,
      todayContext,
      conversation,
      currentItems,
    }: {
      text: string
      todayContext: string
      conversation?: Array<{ role: 'user' | 'assistant'; content: string }>
      currentItems?: Array<{ name: string; quantity: string; calories: number; protein: number; carbs: number; fat: number }>
    }) => {
      const body: Record<string, unknown> = { manageMode: true, text, todayContext, healthProfile: '' }
      if (conversation?.length) body.conversation = conversation
      if (currentItems?.length) body.currentItems = currentItems
      const { data, error } = await supabase.functions.invoke('ai-meal-log', { body })
      if (error) throw error
      return data as MealManageResult
    },
  })
}

export function useMealSuggest() {
  return useMutation({
    mutationFn: async ({ mealType, preferences }: { mealType: string; preferences?: string }) => {
      const { data, error } = await supabase.functions.invoke('ai-meal-suggest', {
        body: { mealType, preferences },
      })
      if (error) throw error
      return data as { suggestion?: string; disclaimer?: string }
    },
  })
}

export function useDailyReport() {
  return useMutation({
    mutationFn: async ({ todayIntake }: { todayIntake: unknown }) => {
      const { data, error } = await supabase.functions.invoke('ai-daily-report', {
        body: { todayIntake },
      })
      if (error) throw error
      return data as { report?: string; disclaimer?: string }
    },
  })
}

export interface AssistantParseResult {
  intent: string
  fields: Record<string, unknown>
  missingFields: string[]
  confidence: number
}

export interface AssistantContextPayload {
  nowISO?: string
  expenseCategories?: string[]
  incomeCategories?: string[]
  essentialCategories?: string[]
  vehicles?: string[]
  tasks?: Array<{ id: string; name: string; due?: string }>
  people?: string[]
  essentials?: string[]
  fixedExpenses?: string[]
  screens?: string[]
}

/**
 * Parse one utterance (typed or voice-transcribed) into a structured action
 * via the deployed `ai-assistant` edge function — the same parser the mobile
 * Assistant uses. The function only extracts intent + fields; it never sees
 * balances or transaction history and never writes anything itself.
 */
export function useAssistantParse() {
  return useMutation({
    mutationFn: async ({ transcript, context }: { transcript: string; context: AssistantContextPayload }) => {
      const { data, error } = await supabase.functions.invoke('ai-assistant', {
        body: { transcript, context },
        // Never leave the assistant spinner hanging on a stalled request.
        timeout: 20_000,
      })
      if (error) throw error
      return data as AssistantParseResult
    },
  })
}

export function useSleepInsight() {
  return useMutation({
    mutationFn: async ({
      nights,
    }: {
      nights: Array<{
        startTime: string
        endTime: string
        durationHours: number
        quality: number | null
        interruptions: number
      }>
    }) => {
      const { data, error } = await supabase.functions.invoke('ai-sleep-insight', {
        body: { nights },
      })
      if (error) throw error
      return data as { insight?: string; disclaimer?: string }
    },
  })
}