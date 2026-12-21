/**
 * usePersonalSync — Supabase pull/push sync hook and queue helpers for the personal module.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../services/supabaseClient";
import { useAuth } from "../../../services/AuthProvider";
import { enqueue } from "../../../services/syncQueue";
import { hasPendingForEntity, unionPeekPendingInto } from "../../../services/pendingRegistry";
import { listsEqual, reconcileById, stableEqual, waitForHydration } from "../../../services/reconcileList";
import { usePersonalStore, PersonalGoal, Note, Recipe, MealPlan, BuyListItem, GroceryItem } from "../store";
import type { RoutineEssentialItem } from "../routineUtils";
import { ROUTINE_CATEGORIES, ROUTINE_STATUSES } from "../routineUtils";

function routineFromRow(r: Record<string, unknown>): RoutineEssentialItem {
  const category = ROUTINE_CATEGORIES.includes(r.category as never)
    ? (r.category as RoutineEssentialItem['category'])
    : 'Personal Care';
  const status = ROUTINE_STATUSES.includes(r.status as never)
    ? (r.status as RoutineEssentialItem['status'])
    : 'Using';
  return {
    id: r.id as string,
    name: (r.name as string) ?? '',
    category,
    brand: (r.brand as string | null) ?? '',
    price: Number(r.price ?? 0),
    link: (r.link as string | null) ?? '',
    reminderDate: (r.reminder_date as string | null) ?? null,
    reminderTime: (r.reminder_time as string | null) || '09:00',
    repeatDays: Number(r.repeat_days ?? 0),
    notes: (r.notes as string | null) ?? '',
    status,
    lastPurchasedDate: (r.last_purchased_date as string | null) ?? null,
    createdAt: (r.created_at as string) ?? new Date().toISOString(),
    updatedAt: (r.updated_at as string) ?? '',
  };
}

function routineToRow(userId: string, i: RoutineEssentialItem): Record<string, unknown> {
  return {
    id: i.id, user_id: userId, name: i.name, category: i.category, brand: i.brand || '',
    price: i.price, link: i.link || null, reminder_date: i.reminderDate,
    reminder_time: i.reminderTime || '09:00', repeat_days: i.repeatDays,
    notes: i.notes || null, status: i.status, last_purchased_date: i.lastPurchasedDate,
    created_at: i.createdAt, updated_at: i.updatedAt || new Date().toISOString(),
  };
}

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

let _hasPersonalSeeded = false;

export function usePersonalSync() {
  const { user } = useAuth();
  const [state, setState] = useState<SyncState>({
    loading: true,
    error: null,
    lastSyncAt: null,
  });
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;
    synced.current = true;
    doFullSync(user.id);
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    _hasPersonalSeeded = true;
    setState({ loading: true, error: null, lastSyncAt: null });
    await doPull(user.id);
    setState({ loading: false, error: null, lastSyncAt: new Date() });
  }, [user]);

  return { ...state, pullFromCloud };
}

export async function syncPersonalNow(userId: string): Promise<SyncState> {
  _hasPersonalSeeded = true;
  const state: SyncState = { loading: true, error: null, lastSyncAt: null };
  await doPull(userId);
  state.loading = false;
  state.lastSyncAt = new Date();
  return state;
}

/**
 * Recovery path: replace the local lists with the cloud rows. The normal pull
 * is add-only, so a local restore keeps stale notes/goals/lists forever.
 */
export async function forcePullPersonal(userId: string): Promise<void> {
  const store = usePersonalStore;
  const read = async (table: string) => {
    const { data, error } = await supabase.from(table).select('*').eq('user_id', userId);
    if (error) console.warn('[PersonalSync] force pull failed:', table, error.message);
    return (data ?? []) as Array<Record<string, unknown>>;
  };

  const goals = await read('goals');
  if (goals.length > 0) {
    store.setState({
      goals: goals.map((r) => ({
        id: r.id as string,
        name: r.title as string,
        completed: Boolean(r.is_completed),
      })) as PersonalGoal[],
    });
  }

  const notes = await read('notes');
  if (notes.length > 0) {
    store.setState({
      notes: notes.map((r) => ({
        id: r.id as string,
        title: r.title as string,
        content: (r.content as string) ?? '',
        date: (r.created_at as string) ?? new Date().toISOString(),
        folder: (r.folder as string) ?? 'Notes',
        pinned: (r.pinned as boolean) ?? false,
        deletedAt: (r.deleted_at as string) ?? null,
      })) as Note[],
    });
  }

  const recipes = await read('recipes');
  if (recipes.length > 0) {
    store.setState({
      recipes: recipes.map((r) => ({
        id: r.id as string,
        title: r.title as string,
        prepTime: String(r.prep_time ?? '') || '0 mins',
        calories: String(r.calories ?? '') || '0 kcal',
        ingredients: safeJSON(r.ingredients as string, []),
        steps: safeJSON(r.steps as string, []),
      })) as Recipe[],
    });
  }

  const buy = await read('buy_list_items');
  if (buy.length > 0) {
    store.setState({
      buyListItems: buy.map((r) => ({
        id: r.id as string,
        name: r.name as string,
        price: Number(r.price ?? 0),
        itemDate: (r.item_date as string | null) ?? null,
        link: (r.link as string | null) ?? '',
        notes: (r.notes as string | null) ?? '',
        completed: Boolean(r.completed),
      })) as BuyListItem[],
    });
  }

  const routineRows = await read('routine_essentials');
  if (routineRows.length > 0) {
    store.setState({
      routineEssentials: routineRows.map(routineFromRow),
    });
  }

  const grocery = await read('grocery_items');
  if (grocery.length > 0) {
    store.setState({
      groceryItems: grocery.map((r) => ({
        id: r.id as string,
        name: r.name as string,
        quantity: (r.quantity as string | null) ?? '',
        price: Number(r.price ?? 0),
        itemDate: (r.item_date as string | null) ?? null,
        link: (r.link as string | null) ?? '',
        notes: (r.notes as string | null) ?? '',
        completed: Boolean(r.completed),
      })) as GroceryItem[],
    });
  }

  // Sleep entries + settings (omitted from recovery before — a forced
  // restore could never bring sleep back).
  const sleepRows = await read('sleep_logs');
  if (sleepRows.length > 0) {
    try {
      const { useSleepStore } = require("../../sleep/store");
      const { isSleepNightRangeDeleted } = require("../../sleep/deletedNights");
      const parseWakeUps = (r: Record<string, unknown>): any[] => {
        const raw = r.wake_ups;
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string') {
          try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch { return []; }
        }
        return [];
      };
      const cloudEntries: any[] = [];
      for (const r of sleepRows) {
        if (await isSleepNightRangeDeleted(r.start_time as string, r.end_time as string | undefined)) continue;
        cloudEntries.push({
          id: r.id as string,
          startTime: r.start_time as string,
          endTime: r.end_time as string,
          quality: (r.quality as number) ?? null,
          mood: (r.mood as string) ?? null,
          interruptions: (r.interruptions as number) ?? 0,
          wakeUps: parseWakeUps(r),
          notes: (r.notes as string) ?? '',
          source: (r.source as string) ?? 'manual',
        });
      }
      const cloudIds = new Set(cloudEntries.map((e: any) => e.id));
      const locals = (useSleepStore.getState().entries as any[]).filter((e: any) => !cloudIds.has(e.id));
      const all = [...locals, ...cloudEntries]
        .sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
      // One night = one record: the tracker, a manual log and the cloud copy
      // can all describe the same night, and a plain concat showed them twice
      // until the next app start. Carry the device-local lane segments onto
      // the record the dedupe keeps before dropping the extras.
      const { dedupeEntries, isSameNight } = require("../../sleep/sleepNights");
      const carried = all.map((e: any) => {
        if (e.stageSegments) return e;
        const donor = all.find((o: any) => o !== e && o.stageSegments && isSameNight(o, e));
        return donor ? { ...e, stageSegments: donor.stageSegments } : e;
      });
      const merged = dedupeEntries(carried);
      if (!listsEqual(merged, useSleepStore.getState().entries)) {
        useSleepStore.setState({ entries: merged });
      }
    } catch (_e) { /* best-effort */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }
}

function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function buildIdMap<T extends { id: string }>(items: T[], data: Array<{ id: string }>): Map<string, string> {
  return new Map(data.map((r, i) => [items[i].id, r.id]));
}

async function doFullSync(userId: string) {
  await doPull(userId);
  _hasPersonalSeeded = true;
}

async function flushQueueForce() {
  try {
    const { processSyncQueue } = require("../../../services/syncQueue");
    await processSyncQueue(true);
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
}

async function doPull(userId: string) {
  // Flush local changes to the cloud FIRST so the pull cannot resurrect stale
  // cloud data over edits the user just made.
  await flushQueueForce();

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }

  const store = usePersonalStore;
  try {
    const habitStoreForSync = require("../../habits/store").useHabitStore;
    const { useSleepStore } = require("../../sleep/store");
    await Promise.all([
      waitForHydration(usePersonalStore),
      waitForHydration(habitStoreForSync),
      waitForHydration(useSleepStore),
    ]);
  } catch (_e) { /* stores unavailable in tests — proceed */ __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }

  // Fetch every table in parallel, then apply the merges below back-to-back.
  // The old sequential awaits landed one table at a time over several
  // seconds, so each screen section popped in separately (visible flicker
  // whenever the cloud fetch was running).
  const [goalsRes, notesRes, recipesRes, dietRes, mealLogsRes, weightRes, habitRes, sleepRes, mealPlansRes, buyRes, groceryRes, routineRes] =
    await Promise.all([
      supabase.from("goals").select("*").eq("user_id", userId),
      supabase.from("notes").select("*").eq("user_id", userId),
      supabase.from("recipes").select("*").eq("user_id", userId),
      supabase.from("diet_plans").select("*").eq("user_id", userId),
      supabase.from("meal_logs").select("*").eq("user_id", userId),
      supabase.from("weight_logs").select("*").eq("user_id", userId),
      supabase.from("habit_logs").select("*").eq("user_id", userId),
      supabase.from("sleep_logs").select("*").eq("user_id", userId),
      supabase.from("meal_plans").select("*").eq("user_id", userId),
      supabase.from("buy_list_items").select("*").eq("user_id", userId),
      supabase.from("grocery_items").select("*").eq("user_id", userId),
      supabase.from("routine_essentials").select("*").eq("user_id", userId),
    ]);
  const { data: goalsData, error: goalsErr } = goalsRes;
  const { data: notesData, error: notesErr } = notesRes;
  const { data: recipesData, error: recipesErr } = recipesRes;
  const { data: dietData, error: dietErr } = dietRes;
  const { data: mealData, error: mealErr } = mealLogsRes;
  const { data: weightData, error: weightErr } = weightRes;
  const { data: habitData, error: habitErr } = habitRes;
  const { data: sleepData, error: sleepErr } = sleepRes;
  const { data: mealPlanData, error: mealPlanErr } = mealPlansRes;
  const { data: buyData, error: buyErr } = buyRes;
  const { data: groceryData, error: groceryErr } = groceryRes;
  const { data: routineData, error: routineErr } = routineRes;

  // --- GOALS ---
  
  if (!goalsErr && goalsData && goalsData.length > 0) {
    const cloudGoals: PersonalGoal[] = (goalsData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      name: r.title as string,
      completed: Boolean(r.is_completed),
    }));
    const merged = reconcileById(store.getState().goals, cloudGoals, 'goals', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().goals)) {
      store.setState({ goals: merged });
    }
  } else if (!_hasPersonalSeeded && goalsData && goalsData.length === 0) {
    await seedGoals(userId);
  }

  // Push only goals missing in cloud (brand-new offline goals)
  const cloudGoalIds = new Set((goalsData ?? []).map((r: any) => r.id as string));
  const localOnlyGoals = store.getState().goals.filter((g) => !cloudGoalIds.has(g.id));
  if (localOnlyGoals.length > 0) {
    const rows = localOnlyGoals.map((g) => ({
      id: g.id, user_id: userId, title: g.name,
      is_completed: g.completed, updated_at: new Date().toISOString(),
    }));
    supabase.from("goals").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[PersonalSync] pushMissing goals:', error.message);
    });
  }

  // --- NOTES ---
  
  if (!notesErr && notesData && notesData.length > 0) {
    const cloudNotes: Note[] = (notesData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      title: r.title as string,
      content: (r.content as string) ?? "",
      date: (r.created_at as string) ?? new Date().toISOString(),
      folder: (r.folder as string) ?? "Notes",
      pinned: (r.pinned as boolean) ?? false,
      deletedAt: (r.deleted_at as string) ?? null,
    }));
    const merged = reconcileById(store.getState().notes, cloudNotes, 'notes', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().notes)) {
      store.setState({ notes: merged });
    }
  } else if (!_hasPersonalSeeded && notesData && notesData.length === 0) {
    await seedNotes(userId);
  }

  // Push only notes missing in cloud
  const cloudNoteIds = new Set((notesData ?? []).map((r: any) => r.id as string));
  const localOnlyNotes = store.getState().notes.filter((n) => !cloudNoteIds.has(n.id));
  if (localOnlyNotes.length > 0) {
    const rows = localOnlyNotes.map((n) => ({
      id: n.id, user_id: userId, title: n.title,
      content: n.content, created_at: n.date, updated_at: new Date().toISOString(),
    }));
    supabase.from("notes").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[PersonalSync] pushMissing notes:', error.message);
    });
  }

  // --- RECIPES ---
  
  if (!recipesErr && recipesData && recipesData.length > 0) {
    const cloudRecipes: Recipe[] = (recipesData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      title: r.title as string,
      prepTime: String(r.prep_time ?? "") || "0 mins",
      calories: String(r.calories ?? "") || "0 kcal",
      ingredients: safeJSON(r.ingredients as string, []),
      steps: safeJSON(r.steps as string, []),
    }));
    const merged = reconcileById(store.getState().recipes, cloudRecipes, 'recipes', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().recipes)) {
      store.setState({ recipes: merged });
    }
  } else if (!_hasPersonalSeeded && recipesData && recipesData.length === 0) {
    await seedRecipes(userId);
  }

  // Push only recipes missing in cloud
  const cloudRecipeIds = new Set((recipesData ?? []).map((r: any) => r.id as string));
  const localOnlyRecipes = store.getState().recipes.filter((r) => !cloudRecipeIds.has(r.id));
  if (localOnlyRecipes.length > 0) {
    const rows = localOnlyRecipes.map((r) => ({
      id: r.id, user_id: userId, title: r.title,
      prep_time: parseInt(r.prepTime) || 0,
      calories: parseInt(r.calories) || 0,
      ingredients: JSON.stringify(r.ingredients),
      steps: JSON.stringify(r.steps),
      updated_at: new Date().toISOString(),
    }));
    supabase.from("recipes").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[PersonalSync] pushMissing recipes:', error.message);
    });
  }

  // --- DIET PLANS ---

  // mergeMeals has no per-row pending concept (7 day-objects aggregated
  // from many diet_plans rows): if any slot edit is still queued, keep
  // the local plan whole this pull — the next pull (after the flush)
  // applies cloud state. Without this, a slot edit made during the
  // fetch flipped back to the stale cloud meal name.
  if (!dietErr && dietData && dietData.length > 0 && !hasPendingForEntity("diet_plans")) {
    const mealsFromDB = mealsFromRows(dietData as Array<Record<string, unknown>>);
    const localMeals = store.getState().meals;
    const merged = mergeMeals(localMeals, mealsFromDB);
    if (!listsEqual(merged, localMeals)) {
      store.setState({ meals: merged });
    }
  } else if (!_hasPersonalSeeded && dietData && dietData.length === 0) {
    await seedDietPlans(userId);
  }

  // --- MEAL LOGS ---
  
  if (!mealErr && mealData && mealData.length > 0) {
    try {
      const { useMealStore } = require("../../meals/store");
      const mealStore = useMealStore;
      await waitForHydration(mealStore);
      const cloudEntries: any[] = (mealData as Array<Record<string, unknown>>).map((r) => ({
        id: r.id as string,
        date: r.date as string,
        mealType: r.meal_type as string,
        items: safeJSON(r.items as string, []),
        notes: (r.notes as string) ?? "",
      }));
      const merged = reconcileById(mealStore.getState().entries as any[], cloudEntries, 'meal_logs', pendingIds);
      if (JSON.stringify(merged) !== JSON.stringify(mealStore.getState().entries)) {
        mealStore.setState({ entries: merged });
      }
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- WEIGHT LOGS ---
  
  if (!weightErr && weightData && weightData.length > 0) {
    try {
      const { useWeightStore } = require("../../meals/weightStore");
      const weightStore = useWeightStore;
      await waitForHydration(weightStore);
      const cloudEntries: any[] = (weightData as Array<Record<string, unknown>>).map((r) => ({
        id: r.id as string,
        date: r.date as string,
        weightKg: r.weight_kg as number,
        notes: (r.notes as string) ?? "",
      }));
      const merged = reconcileById(weightStore.getState().entries as any[], cloudEntries, 'weight_logs', pendingIds);
      merged.sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
      if (JSON.stringify(merged) !== JSON.stringify(weightStore.getState().entries)) {
        weightStore.setState({ entries: merged });
      }
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- HABIT LOGS ---
  
  if (!habitErr && habitData) {
    try {
      const { useHabitStore } = require("../../habits/store");
      const habitStore = useHabitStore;
      const cloudDays: any[] = (habitData as Array<Record<string, unknown>>).map((r) => ({
        id: r.id as string,
        day: r.log_date as string,
        habits: (() => {
          try { return JSON.parse(r.habits as string); } catch { return []; }
        })(),
        notes: (r.notes as string) ?? '',
      }));
      // Reconcile by day: cloud replaces local per day (web edits win),
      // days missing from cloud drop unless a habit_logs op is pending.
      // Merge-time union first: a tick made during the fetch above was not
      // in the pre-fetch pendingIds snapshot — without the union the stale
      // cloud row overwrote it (tick → untick) until the queued push landed
      // and realtime pulled again (tick): the visible flip-flop.
      unionPeekPendingInto(pendingIds);
      const cloudByDay = new Map(cloudDays.map((d: any) => [d.day, d]));
      const localDays = habitStore.getState().days as any[];
      const localDaySet = new Set(localDays.map((d: any) => d.day));
      const mergedDays: any[] = [];
      for (const local of localDays) {
        const cloud = cloudByDay.get(local.day);
        const pending = cloud ? pendingIds.has(`habit_logs|${cloud.id}`) : pendingIds.has(`habit_logs|${local.id ?? ''}`);
        if (pending) mergedDays.push(local);
        else if (cloud) mergedDays.push(cloud);
      }
      for (const cloud of cloudDays) {
        if (!localDaySet.has(cloud.day) && !pendingIds.has(`habit_logs|${cloud.id}`)) {
          mergedDays.push(cloud);
        }
      }
      mergedDays.sort((a: any, b: any) => (a.day < b.day ? 1 : -1));
      if (JSON.stringify(mergedDays) !== JSON.stringify(localDays)) {
        habitStore.setState({ days: mergedDays });
      }
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- USER SETTINGS (editable habit defs + career goals) ---
  // Latest write wins: only pull when no local user_settings ops are queued.
  // (pendingIds keys on data.id, which settings ops don't carry — check the
  // queue by entity instead.)
  let hasSettingsPending = [...pendingIds].some((k) => k.startsWith("user_settings|"));
  if (!hasSettingsPending) {
    try {
      const { hasPendingEntity } = require("../../../services/syncQueue");
      hasSettingsPending = await hasPendingEntity("user_settings");
    } catch (_e) { /* proceed without the guard */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }
  if (!hasSettingsPending) {
    const { data: settingsData, error: settingsErr } = await supabase
      .from("user_settings")
      .select("habit_defs, career_goals_json")
      .eq("user_id", userId)
      .maybeSingle();
    if (!settingsErr && settingsData) {
      try {
        const { useHabitStore } = require("../../habits/store");
        const rawDefs = (settingsData as Record<string, unknown>).habit_defs as string | null;
        if (rawDefs) {
          const parsed = JSON.parse(rawDefs);
          if (Array.isArray(parsed) && parsed.length > 0
            && !stableEqual(parsed, useHabitStore.getState().habitOverrides)) {
            useHabitStore.setState({ habitOverrides: parsed });
          }
        } else if (useHabitStore.getState().habitOverrides !== null) {
          useHabitStore.setState({ habitOverrides: null });
        }
      } catch (_e) { /* best-effort */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
      try {
        const { useCareerGoalsStore } = require("../../habits/careerGoalsStore");
        const rawGoals = (settingsData as Record<string, unknown>).career_goals_json as string | null;
        if (rawGoals) {
          const parsed = JSON.parse(rawGoals);
          if (Array.isArray(parsed) && parsed.length > 0
            && !stableEqual(parsed, useCareerGoalsStore.getState().overrides)) {
            useCareerGoalsStore.setState({ overrides: parsed });
          }
        } else if (useCareerGoalsStore.getState().overrides !== null) {
          useCareerGoalsStore.setState({ overrides: null });
        }
      } catch (_e) { /* best-effort */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
    }
  }

  // --- SLEEP SETTINGS (reminder + auto-tracker config) ---
  // Separate best-effort query: before migration 0063 is pushed the
  // column doesn't exist and this select errors harmlessly (isolated
  // from the habit/goals settings above). Guarded by the same
  // user_settings-pending check so a queued local edit isn't flipped.
  if (!hasSettingsPending) {
    try {
      const { data: sleepSettingsRow, error: sleepSettingsErr } = await supabase
        .from("user_settings")
        .select("sleep_settings_json")
        .eq("user_id", userId)
        .maybeSingle();
      const rawSleepSettings = !sleepSettingsErr ? (sleepSettingsRow as Record<string, unknown> | null)?.sleep_settings_json as string | null : null;
      if (rawSleepSettings) {
        const parsed = JSON.parse(rawSleepSettings);
        const { useSleepStore } = require("../../sleep/store");
        const cur = useSleepStore.getState();
        const nextAuto = parsed?.autoConfig ? { ...cur.autoConfig, ...parsed.autoConfig } : cur.autoConfig;
        const nextReminder = parsed && 'reminderTime' in parsed ? parsed.reminderTime : cur.reminderTime;
        if (!stableEqual(nextAuto, cur.autoConfig) || !stableEqual(nextReminder, cur.reminderTime)) {
          useSleepStore.setState({ autoConfig: nextAuto, reminderTime: nextReminder });
        }
      }
    } catch (_e) { /* best-effort */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- SLEEP LOGS ---
  
  if (!sleepErr && sleepData) {
    try {
      const { useSleepStore } = require("../../sleep/store");
      const { isSameNight } = require("../../sleep/sleepNights");
      const { isSleepNightRangeDeleted } = require("../../sleep/deletedNights");
      const sleepStore = useSleepStore;
      const existingIds = new Set(sleepStore.getState().entries.map((e: any) => e.id));
      const localEntries = sleepStore.getState().entries as any[];
      const newEntries: any[] = [];
      // Cloud stores the wake-up list as JSON; older rows may still be a string.
      const parseWakeUps = (r: Record<string, unknown>): any[] => {
        const raw = r.wake_ups;
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string') {
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch { return []; }
        }
        return [];
      };
      // Live rows (hourly backup of the running night, id `live_<date>`) are
      // refreshed in place, not skipped as "already present" — otherwise the
      // log would freeze at the hour they were first pulled.
      const liveRefresh = new Map<string, { startTime: string; endTime: string; interruptions: number; wakeUps: any[]; notes: string; source: string }>();
      // Merge-time pending re-check (edits made during the fetch).
      unionPeekPendingInto(pendingIds);
      const cloudIds = new Set<string>();
      const cloudUpdates = new Map<string, any>();
      const toEntry = (r: Record<string, unknown>) => ({
        id: r.id as string,
        startTime: r.start_time as string,
        endTime: r.end_time as string,
        quality: (r.quality as number) ?? null,
        mood: (r.mood as string) ?? null,
        interruptions: (r.interruptions as number) ?? 0,
        wakeUps: parseWakeUps(r),
        notes: (r.notes as string) ?? '',
        source: (r.source as string) ?? 'manual',
      });
      for (const r of sleepData as Array<Record<string, unknown>>) {
        const id = r.id as string;
        cloudIds.add(id);
        // The user deleted this night — never re-add or refresh it.
        // Nights can straddle midnight; check both local days.
        if (await isSleepNightRangeDeleted(r.start_time as string, r.end_time as string | undefined)) continue;
        if (existingIds.has(id)) {
          if (id.startsWith('live_')) {
            // Pending guard: a user edit to the live night (queued)
            // beats the inference backup — previously this refresh
            // overwrote local edits with stale cloud values.
            if (!pendingIds.has(`sleep_logs|${id}`)) {
              liveRefresh.set(id, {
                startTime: r.start_time as string,
                endTime: r.end_time as string,
                interruptions: (r.interruptions as number) ?? 0,
                wakeUps: parseWakeUps(r),
                notes: (r.notes as string) ?? 'Auto-detected (live)',
                source: (r.source as string) ?? 'auto-motion',
              });
            }
          } else if (!pendingIds.has(`sleep_logs|${id}`)) {
            // Cloud version of an existing night wins (web edits reach
            // mobile). Was add-only before: web edits never arrived.
            cloudUpdates.set(id, toEntry(r));
          }
          continue;
        }
        if (pendingIds.has(`sleep_logs|${id}`)) continue;
        // One NIGHT = one record: a cloud row for a night we already have is
        // a duplicate, not a new night.
        const range = {
          startTime: r.start_time as string,
          endTime: r.end_time as string,
        };
        if (localEntries.some((e: any) => isSameNight(e, range))) continue;
        if (newEntries.some((e: any) => isSameNight(e, range))) continue;
        newEntries.push({
          id,
          startTime: range.startTime,
          endTime: range.endTime,
          quality: (r.quality as number) ?? null,
          mood: (r.mood as string) ?? null,
          interruptions: (r.interruptions as number) ?? 0,
          wakeUps: parseWakeUps(r),
          notes: (r.notes as string) ?? '',
          source: (r.source as string) ?? 'manual',
        });
      }
      // Apply over the FRESHEST local entries (edits made during the
      // fetch are pending-protected above and keep their local rows).
      const currentEntries = sleepStore.getState().entries as any[];
      let mergedAll = currentEntries.map((e: any) => {
        const upd = cloudUpdates.get(e.id);
        if (upd) {
          if (stableEqual(e, upd)) return e;
          // Device-local fields have no DB column — a cloud win must not
          // wipe the widget's stored lane segments or the answered state of
          // the one-time morning question.
          return {
            ...upd,
            stageSegments: upd.stageSegments ?? e.stageSegments,
            ambiguousWake: upd.ambiguousWake ?? e.ambiguousWake,
            wakePromptAnswered: e.wakePromptAnswered ?? upd.wakePromptAnswered,
          };
        }
        const r = liveRefresh.get(e.id);
        return r && !stableEqual(e, { ...e, ...r }) ? { ...e, ...r } : e;
      });
      if (newEntries.length > 0) mergedAll = [...newEntries, ...mergedAll];
      mergedAll.sort((a: any, b: any) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
      if (!listsEqual(mergedAll, currentEntries)) {
        sleepStore.setState({ entries: mergedAll });
      }
      // Push-missing rescue (siblings do this; sleep never did): a
      // local night the cloud has never seen — lost queue op, by any
      // path — goes back up instead of living only on this device.
      for (const e of localEntries as any[]) {
        if (e.id.startsWith('live_') || cloudIds.has(e.id) || pendingIds.has(`sleep_logs|${e.id}`)) continue;
        if (await isSleepNightRangeDeleted(e.startTime, e.endTime)) continue;
        enqueue('sleep_logs', 'create', {
          id: e.id,
          user_id: userId,
          start_time: e.startTime,
          end_time: e.endTime,
          quality: e.quality ?? null,
          mood: e.mood ?? null,
          interruptions: e.interruptions ?? 0,
          wake_ups: e.wakeUps ?? [],
          notes: e.notes ?? '',
          source: e.source ?? 'manual',
          updated_at: new Date().toISOString(),
        }).catch((err: Error) => console.warn('[PersonalSync] sleep push-missing failed:', err.message));
      }
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- MEAL PLANS (planner) ---
  
  if (!mealPlanErr && mealPlanData) {
    try {
      const { useMealPlannerStore } = require("../../meals/plannerStore");
      const plannerStore = useMealPlannerStore;
      await waitForHydration(plannerStore);
      const cloudPlans: any[] = (mealPlanData as Array<Record<string, unknown>>).map((r) => ({
        id: r.id as string,
        date: r.plan_date as string,
        slot: r.slot as string,
        recipeId: (r.recipe_id as string | null) ?? null,
        title: r.title as string,
        notes: (r.notes as string) ?? "",
        done: Boolean(r.done),
      }));
      const merged = reconcileById(plannerStore.getState().plans as any[], cloudPlans, 'meal_plans', pendingIds);
      if (JSON.stringify(merged) !== JSON.stringify(plannerStore.getState().plans)) {
        plannerStore.setState({ plans: merged });
      }
    } catch (_e) { /* best-effort */  __DEV__ && console.warn('[usePersonalSync] suppressed error', _e); }
  }

  // --- BUY LIST ITEMS ---
  
  if (!buyErr && buyData) {
    const cloudItems: BuyListItem[] = (buyData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      price: Number(r.price ?? 0),
      itemDate: (r.item_date as string | null) ?? null,
      link: (r.link as string | null) ?? '',
      notes: (r.notes as string | null) ?? '',
      completed: Boolean(r.completed),
      createdAt: (r.created_at as string | null) ?? undefined,
      position: r.position == null ? undefined : Number(r.position),
    }));
    const merged = reconcileById(store.getState().buyListItems, cloudItems, 'buy_list_items', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().buyListItems)) {
      store.setState({ buyListItems: merged });
    }
  }

  // Push only buy items missing in cloud
  const cloudBuyIds = new Set((buyData ?? []).map((r: any) => r.id as string));
  const localOnlyBuy = store.getState().buyListItems.filter((i) => !cloudBuyIds.has(i.id));
  if (localOnlyBuy.length > 0) {
    const rows = localOnlyBuy.map((i) => ({
      id: i.id, user_id: userId, name: i.name, price: i.price,
      item_date: i.itemDate, link: i.link || null, notes: i.notes || null,
      completed: i.completed, position: i.position ?? null,
      created_at: i.createdAt ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from("buy_list_items").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[PersonalSync] pushMissing buy_list_items:', error.message);
    });
  }

  // --- GROCERY ITEMS ---
  
  if (!groceryErr && groceryData) {
    const cloudItems: GroceryItem[] = (groceryData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      quantity: (r.quantity as string | null) ?? '',
      price: Number(r.price ?? 0),
      itemDate: (r.item_date as string | null) ?? null,
      link: (r.link as string | null) ?? '',
      notes: (r.notes as string | null) ?? '',
      completed: Boolean(r.completed),
    }));
    const merged = reconcileById(store.getState().groceryItems, cloudItems, 'grocery_items', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().groceryItems)) {
      store.setState({ groceryItems: merged });
    }
  }

  // Push only grocery items missing in cloud
  const cloudGroceryIds = new Set((groceryData ?? []).map((r: any) => r.id as string));
  const localOnlyGrocery = store.getState().groceryItems.filter((i) => !cloudGroceryIds.has(i.id));
  if (localOnlyGrocery.length > 0) {
    const rows = localOnlyGrocery.map((i) => ({
      id: i.id, user_id: userId, name: i.name, quantity: i.quantity, price: i.price,
      item_date: i.itemDate, link: i.link || null, notes: i.notes || null,
      completed: i.completed, updated_at: new Date().toISOString(),
    }));
    supabase.from("grocery_items").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[PersonalSync] pushMissing grocery_items:', error.message);
    });
  }

  // --- ROUTINE ESSENTIALS ---
  // Merge by id + updated_at (not add-only): edits made on another device
  // must win over the local copy, and queued local edits are protected.
  
  if (!routineErr && routineData) {
    const cloudItems = (routineData as Array<Record<string, unknown>>).map((r) => routineFromRow(r));
    const merged = reconcileById(store.getState().routineEssentials, cloudItems, 'routine_essentials', pendingIds);
    if ((merged as unknown) !== (store.getState().routineEssentials as unknown)) {
      store.setState({ routineEssentials: merged });
    }

    // Push only essentials missing in cloud
    const cloudIds = new Set((routineData ?? []).map((r: any) => r.id as string));
    const localOnly = store.getState().routineEssentials.filter((i) => !cloudIds.has(i.id));
    if (localOnly.length > 0) {
      const rows = localOnly.map((i) => routineToRow(userId, i));
      supabase.from("routine_essentials").upsert(rows, { onConflict: "id" }).then(({ error }) => {
        if (error) console.warn('[PersonalSync] pushMissing routine_essentials:', error.message);
      });
    }
  }

  const prevPersonalSync = store.getState().lastPersonalSyncedAt;
  if (!prevPersonalSync || Date.now() - new Date(prevPersonalSync).getTime() > 60000) {
    store.getState().setLastPersonalSyncedAt(new Date().toISOString());
  }
}

// --- SEED FUNCTIONS ---

async function seedGoals(userId: string) {
  const items = usePersonalStore.getState().goals;
  if (items.length === 0) return;
  const rows = items.map((g) => ({
    id: uuid(), user_id: userId, title: g.name,
    is_completed: g.completed, updated_at: new Date().toISOString(),
  }));
  const { data } = await supabase.from("goals").upsert(rows, { onConflict: "id" }).select("id");
  if (data) {
    const idMap = buildIdMap(items, data);
    const updated = items.map((g) => ({ ...g, id: idMap.get(g.id) ?? g.id }));
    usePersonalStore.setState({ goals: updated });
  }
}

async function seedNotes(userId: string) {
  const items = usePersonalStore.getState().notes;
  if (items.length === 0) return;
  const rows = items.map((n) => ({
    id: uuid(), user_id: userId, title: n.title,
    content: n.content, created_at: n.date, updated_at: new Date().toISOString(),
  }));
  const { data } = await supabase.from("notes").upsert(rows, { onConflict: "id" }).select("id");
  if (data) {
    const idMap = buildIdMap(items, data);
    const updated = items.map((n) => ({ ...n, id: idMap.get(n.id) ?? n.id }));
    usePersonalStore.setState({ notes: updated });
  }
}

async function seedRecipes(userId: string) {
  const items = usePersonalStore.getState().recipes;
  if (items.length === 0) return;
  const rows = items.map((r) => ({
    id: uuid(), user_id: userId, title: r.title,
    prep_time: parseInt(r.prepTime) || 0,
    calories: parseInt(r.calories) || 0,
    ingredients: JSON.stringify(r.ingredients),
    steps: JSON.stringify(r.steps),
    updated_at: new Date().toISOString(),
  }));
  const { data } = await supabase.from("recipes").upsert(rows, { onConflict: "id" }).select("id");
  if (data) {
    const idMap = buildIdMap(items, data);
    const updated = items.map((r) => ({ ...r, id: idMap.get(r.id) ?? r.id }));
    usePersonalStore.setState({ recipes: updated });
  }
}

async function seedDietPlans(userId: string) {
  const meals = usePersonalStore.getState().meals;
  if (meals.length === 0) return;
  const rows: Array<Record<string, unknown>> = [];
  for (const day of meals) {
    const dayId = uuid();
    const slots: Array<{ meal_type: string; meal_name: string }> = [
      { meal_type: "breakfast", meal_name: day.breakfast },
      { meal_type: "lunch", meal_name: day.lunch },
      { meal_type: "dinner", meal_name: day.dinner },
      { meal_type: "snack", meal_name: day.snack },
    ];
    for (const slot of slots) {
      if (!slot.meal_name) continue;
      rows.push({
        id: dayId, user_id: userId, day: day.day,
        meal_type: slot.meal_type, meal_name: slot.meal_name,
        updated_at: new Date().toISOString(),
      });
    }
  }
  supabase.from("diet_plans").upsert(rows, { onConflict: "id" }).then(({ error }) => {
    if (error) console.warn('[PersonalSync] seed diet_plans:', error.message);
  });
}

// --- MERGE HELPERS ---

function safeJSON(raw: string | null | undefined, fallback: any): any {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function mealsFromRows(rows: Array<Record<string, unknown>>): MealPlan[] {
  const map = new Map<string, MealPlan>();
  for (const r of rows) {
    const day = r.day as string;
    if (!map.has(day)) {
      map.set(day, { day, breakfast: "", lunch: "", dinner: "", snack: "" });
    }
    const plan = map.get(day)!;
    const mt = r.meal_type as string;
    const mn = r.meal_name as string;
    if (mt === "breakfast") plan.breakfast = mn;
    else if (mt === "lunch") plan.lunch = mn;
    else if (mt === "dinner") plan.dinner = mn;
    else if (mt === "snack") plan.snack = mn;
  }
  return Array.from(map.values());
}

function mergeMeals(local: MealPlan[], remote: MealPlan[]): MealPlan[] {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const merged: MealPlan[] = [];
  for (const d of days) {
    const localDay = local.find((m) => m.day === d);
    const remoteDay = remote.find((m) => m.day === d);
    if (remoteDay) {
      merged.push({
        day: d,
        breakfast: remoteDay.breakfast || localDay?.breakfast || "",
        lunch: remoteDay.lunch || localDay?.lunch || "",
        dinner: remoteDay.dinner || localDay?.dinner || "",
        snack: remoteDay.snack || localDay?.snack || "",
      });
    } else if (localDay) {
      merged.push(localDay);
    }
  }
  if (merged.length === 0) merged.push(...local);
  return merged;
}

// --- QUEUE HELPERS ---

export function queueGoalSync(
  userId: string,
  action: "create" | "update" | "delete",
  goal: PersonalGoal
) {
  enqueue("goals", action, {
    id: goal.id, user_id: userId, title: goal.name,
    is_completed: goal.completed, updated_at: new Date().toISOString(),
  }).catch((e: Error) => console.warn('[PersonalSync] queueGoalSync failed:', e));
}

export function queueRecipeSync(
  userId: string,
  action: "create" | "update" | "delete",
  recipe: Partial<Recipe> & { id: string }
) {
  const data: Record<string, unknown> = { id: recipe.id, user_id: userId };
  if (recipe.title !== undefined) data.title = recipe.title;
  if (recipe.prepTime !== undefined) data.prep_time = parseInt(recipe.prepTime) || 0;
  if (recipe.calories !== undefined) data.calories = parseInt(recipe.calories) || 0;
  if (recipe.ingredients !== undefined) data.ingredients = JSON.stringify(recipe.ingredients);
  if (recipe.steps !== undefined) data.steps = JSON.stringify(recipe.steps);
  data.updated_at = new Date().toISOString();
  enqueue("recipes", action, data).catch((e: Error) => console.warn('[PersonalSync] queueRecipeSync failed:', e));
}
