/**
 * MealStore — Zustand store for meal logging entries, macro items, and AI chat history.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MacroSet } from './nutrition';

export interface MealFoodItem {
  name: string;
  quantity: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Eaten weight in grams; with per100g the macros are derived from it. */
  grams?: number;
  /** The label's values per 100 g, so a different weight is pure maths. */
  per100g?: MacroSet;
}

/** A per-100g food fact the user saved for later meals. */
export interface SavedFood {
  id: string;
  name: string;
  per100g: MacroSet;
  savedAt: string;
}

/**
 * Foods eaten daily, pre-loaded so they are added by weight instead of being
 * re-typed and re-estimated every day. Values are per 100 g/ml and editable.
 *  - Bagrry's muesli: 380 kcal · 10 P · 56 C · 12 F per 100 g
 *  - Sid's Farm buffalo milk: 89.3 kcal · 3.7 P · 5.1 C · 6 F per 100 ml
 */
export const STARTER_FOODS: SavedFood[] = [
  {
    id: 'food_muesli_bagrry',
    name: "Bagrry's Muesli (Fruits, Nuts & Seeds)",
    per100g: { calories: 380, protein: 10, carbs: 56, fat: 12 },
    savedAt: '2026-12-21T00:00:00.000Z',
  },
  {
    id: 'food_buffalo_milk_sids',
    name: "Sid's Farm Buffalo Milk",
    per100g: { calories: 89.3, protein: 3.7, carbs: 5.1, fat: 6 },
    savedAt: '2026-12-21T00:00:00.000Z',
  },
];

export interface MealLogEntry {
  id: string;
  date: string;
  mealType: 'breakfast' | 'lunch' | 'snack' | 'dinner';
  items: MealFoodItem[];
  notes: string;
}

export interface MealAIMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  date: string;
}

interface MealState {
  entries: MealLogEntry[];
  aiMessages: MealAIMessage[];
  /** Per-100g facts saved from labels or from a meal, reusable by weight. */
  savedFoods: SavedFood[];
  /** The daily foods were seeded once (deleting them keeps them deleted). */
  starterFoodsSeeded: boolean;
  dailyCalorieTarget: number;
  dailyProteinTarget: number;
  dailyCarbsTarget: number;
  dailyFatTarget: number;
  dailyWaterTarget: number;
  /** When OFF, no meal-slot system reminders and no missed-meal nudges fire. */
  mealRemindersEnabled: boolean;
  setTargets: (calories: number, protein: number, carbs: number, fat: number, water: number) => void;
  setMealRemindersEnabled: (enabled: boolean) => void;
  addEntry: (entry: Omit<MealLogEntry, 'id'>, userId?: string) => string;
  editEntry: (id: string, data: Partial<MealLogEntry>, userId?: string) => void;
  deleteEntry: (id: string, userId?: string) => void;
  /** Save a food's per-100g values; the same name replaces the old row. */
  saveFood: (name: string, per100g: MacroSet) => void;
  removeSavedFood: (id: string) => void;
  addAIMessage: (role: 'user' | 'assistant', text: string) => void;
  clearAIChat: () => void;
  getTodayTotals: () => { calories: number; protein: number; carbs: number; fat: number; water: number };
}

function flush() {
  setTimeout(() => {
    try {
      const { processSyncQueue } = require('../../services/syncQueue');
      processSyncQueue().catch((_e: Error) => {});
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
  }, 300);
}

async function enq(entity: string, action: string, data: Record<string, unknown>) {
  try {
    const { enqueue } = require('../../services/syncQueue');
    await enqueue(entity, action as 'create' | 'update' | 'delete', data);
    flush();
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
}

export const useMealStore = create<MealState>()(
  persist(
    (set, get) => ({
      entries: [],
      aiMessages: [],
      savedFoods: STARTER_FOODS,
      starterFoodsSeeded: true,
      dailyCalorieTarget: 2650,
      dailyProteinTarget: 130,
      dailyCarbsTarget: 340,
      dailyFatTarget: 85,
      dailyWaterTarget: 2.8,
      mealRemindersEnabled: true,
      setTargets: (calories, protein, carbs, fat, water) => set({ dailyCalorieTarget: calories, dailyProteinTarget: protein, dailyCarbsTarget: carbs, dailyFatTarget: fat, dailyWaterTarget: water }),
      setMealRemindersEnabled: (enabled) => set({ mealRemindersEnabled: enabled }),
      addEntry: (entry, userId) => {
        const id = Math.random().toString(36).substring(2, 9);
        const newEntry: MealLogEntry = { ...entry, id };
        set((s) => ({ entries: [newEntry, ...s.entries] }));
        enq('meal_logs', 'create', {
          id, user_id: userId || null, date: newEntry.date, meal_type: newEntry.mealType,
          items: JSON.stringify(newEntry.items), notes: newEntry.notes,
          updated_at: new Date().toISOString(),
        });
        return id;
      },
      editEntry: (id, data, userId) => {
        const current = get().entries.find((e) => e.id === id);
        if (!current) return;
        const merged = { ...current, ...data };
        set((s) => ({ entries: s.entries.map((e) => (e.id === id ? merged : e)) }));
        enq('meal_logs', 'create', {
          id, user_id: userId || null, date: merged.date, meal_type: merged.mealType,
          items: JSON.stringify(merged.items), notes: merged.notes,
          updated_at: new Date().toISOString(),
        });
      },
      deleteEntry: (id, userId) => {
        set((s) => ({ entries: s.entries.filter((e) => e.id !== id) }));
        enq('meal_logs', 'delete', { id, user_id: userId || null });
      },
      saveFood: (name, per100g) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const row: SavedFood = {
          id: `food_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: trimmed,
          per100g,
          savedAt: new Date().toISOString(),
        };
        // One row per food: saving the same name again updates its values.
        set((s) => ({
          savedFoods: [
            row,
            ...s.savedFoods.filter((f) => f.name.toLowerCase() !== trimmed.toLowerCase()),
          ],
        }));
      },
      removeSavedFood: (id) =>
        set((s) => ({ savedFoods: s.savedFoods.filter((f) => f.id !== id) })),
      addAIMessage: (role, text) => {
        const msg: MealAIMessage = {
          id: Math.random().toString(36).substring(2, 9),
          role,
          text,
          date: new Date().toISOString(),
        };
        set((s) => ({ aiMessages: [...s.aiMessages, msg] }));
      },
      clearAIChat: () => set({ aiMessages: [] }),
      getTodayTotals: () => {
        const today = new Date().toISOString().slice(0, 10);
        const todayEntries = get().entries.filter((e) => e.date.slice(0, 10) === today);
        return todayEntries.reduce(
          (acc, e) => {
            for (const item of e.items) {
              acc.calories += item.calories || 0;
              acc.protein += item.protein || 0;
              acc.carbs += item.carbs || 0;
              acc.fat += item.fat || 0;
            }
            return acc;
          },
          { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 }
        );
      },
    }),
    {
      name: 'meridian-meal-storage',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      // v1 adds the saved-foods library; v2 seeds the daily foods once (the
      // flag keeps a deleted starter food deleted).
      migrate: (persisted: any) => {
        const next: any = { savedFoods: [], ...(persisted ?? {}) };
        if (!next.starterFoodsSeeded) {
          next.starterFoodsSeeded = true;
          const known = new Set(
            (next.savedFoods ?? []).map((f: SavedFood) => f.name.toLowerCase()),
          );
          next.savedFoods = [
            ...STARTER_FOODS.filter((f) => !known.has(f.name.toLowerCase())),
            ...(next.savedFoods ?? []),
          ];
        }
        return next;
      },
    }
  )
);
