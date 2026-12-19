/**
 * PersonalStore — Zustand store for personal goals, notes, recipes, and meal plan.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { purchasedPatch, type RoutineEssentialItem } from './routineUtils';

export type { RoutineEssentialItem } from './routineUtils';

export interface PersonalGoal {
  id: string;
  name: string;
  completed: boolean;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  date: string;
  /** Apple-Notes-style folder name; 'Notes' is the default. */
  folder: string;
  /** pinned notes float to the top. */
  pinned: boolean;
  /** ISO timestamp when soft-deleted (Recently Deleted); null = alive. */
  deletedAt: string | null;
}

export interface Recipe {
  id: string;
  title: string;
  prepTime: string;
  calories: string;
  ingredients: string[];
  steps: string[];
}

export interface MealPlan {
  day: string;
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}

export interface BuyListItem {
  id: string;
  name: string;
  price: number; // paise
  itemDate: string | null; // YYYY-MM-DD, optional reminder/buy-by date
  link: string;
  notes: string;
  completed: boolean;
  /** ISO timestamp of creation (newest = highest priority by default). */
  createdAt?: string;
  /** Manual order; lower shows first. Long-press arrange overrides recency. */
  position?: number;
}

export interface GroceryItem {
  id: string;
  name: string;
  quantity: string;
  price: number; // paise
  itemDate: string | null;
  link: string;
  notes: string;
  completed: boolean;
}

/** snake_case row for the sync queue (Routine Essentials). */
function routineRow(userId: string | null | undefined, item: RoutineEssentialItem): Record<string, unknown> {
  return {
    id: item.id,
    user_id: userId ?? null,
    name: item.name,
    category: item.category,
    brand: item.brand ?? '',
    price: item.price ?? 0,
    link: item.link || null,
    reminder_date: item.reminderDate ?? null,
    reminder_time: item.reminderTime || '09:00',
    repeat_days: item.repeatDays ?? 0,
    notes: item.notes || null,
    status: item.status,
    last_purchased_date: item.lastPurchasedDate ?? null,
    created_at: item.createdAt,
    updated_at: item.updatedAt || new Date().toISOString(),
  };
}

type BuyOrGrocery = Partial<BuyListItem & GroceryItem> & { id: string };

/** snake_case row for the sync queue (unknown camelCase keys are dropped by syncQueue). */
function genId(): string {
  return Math.random().toString(36).substring(2, 15);
}

function listRow(userId: string | null | undefined, item: BuyOrGrocery): Record<string, unknown> {
  const row: Record<string, unknown> = { id: item.id, user_id: userId ?? null };
  if (item.name !== undefined) row.name = item.name;
  if (item.price !== undefined) row.price = item.price;
  if (item.itemDate !== undefined) row.item_date = item.itemDate;
  if (item.link !== undefined) row.link = item.link;
  if (item.notes !== undefined) row.notes = item.notes;
  if (item.completed !== undefined) row.completed = item.completed;
  if (item.quantity !== undefined) row.quantity = item.quantity;
  if (item.createdAt !== undefined) row.created_at = item.createdAt;
  if (item.position !== undefined) row.position = item.position;
  row.updated_at = new Date().toISOString();
  return row;
}

export interface PersonalSyncMeta {
  lastPersonalSyncedAt: string | null;
  setLastPersonalSyncedAt: (iso: string) => void;
}

function flushSyncQueue() {
  setTimeout(() => {
    try {
      const { processSyncQueue } = require('../../services/syncQueue');
      processSyncQueue().catch((e: Error) => console.warn('[PersonalStore] syncQueue flush failed:', e));
    } catch (e) { console.warn('[PersonalStore] flushSyncQueue failed:', e); }
  }, 300);
}

async function enqueueSync(entity: string, action: string, payload: Record<string, unknown>) {
  try {
    const { enqueue } = require('../../services/syncQueue');
    await enqueue(entity, action as "create" | "update" | "delete", payload);
    flushSyncQueue();
  } catch (e) { console.warn('[PersonalStore] enqueueSync failed:', e); }
}

/**
 * Full-row notes update from the post-set local note. created_at is
 * deliberately omitted: it is the note's original creation time (the
 * pull maps date ← created_at), so sending edit-time would make the
 * note's date jump on every edit.
 */
function enqueueNoteUpdate(note: Note, userId: string | undefined, now: string) {
  enqueueSync('notes', 'update', {
    id: note.id, user_id: userId || null, title: note.title, content: note.content,
    folder: note.folder, pinned: note.pinned, deleted_at: note.deletedAt, updated_at: now,
  });
}

/**
 * Apply a patch to one note and enqueue its full-row update in one step.
 * (created_at is never sent — see enqueueNoteUpdate.)
 */
function patchNoteAndSync(
  get: () => PersonalState,
  set: (partial: Partial<PersonalState>) => void,
  id: string,
  userId: string | undefined,
  now: string,
  patch: (n: Note) => Note,
) {
  let updated: Note | undefined;
  set({ notes: get().notes.map((n) => { if (n.id !== id) return n; updated = patch(n); return updated; }) });
  if (updated) enqueueNoteUpdate(updated, userId, now);
}

interface PersonalState extends PersonalSyncMeta {
  goals: PersonalGoal[];
  notes: Note[];
  recipes: Recipe[];
  meals: MealPlan[];
  buyListItems: BuyListItem[];
  groceryItems: GroceryItem[];
  routineEssentials: RoutineEssentialItem[];
  toggleGoal: (id: string, userId?: string) => void;
  addGoal: (name: string, userId?: string) => PersonalGoal;
  deleteGoal: (id: string, userId?: string) => void;
  addNote: (title: string, content: string, userId?: string, folder?: string) => string;
  deleteNote: (id: string, userId?: string) => void;
  updateNote: (id: string, title: string, content: string, userId?: string) => void;
  /** Soft-delete into Recently Deleted (Apple Notes parity). */
  trashNote: (id: string, userId?: string) => void;
  restoreNote: (id: string, userId?: string) => void;
  purgeNote: (id: string, userId?: string) => void;
  toggleNotePinned: (id: string, userId?: string) => void;
  moveNote: (id: string, folder: string, userId?: string) => void;
  renameFolder: (oldName: string, newName: string, userId?: string) => void;
  addRecipe: (recipe: Omit<Recipe, 'id'>, userId?: string) => string;
  deleteRecipe: (id: string, userId?: string) => void;
  updateRecipe: (id: string, recipe: Partial<Recipe>, userId?: string) => void;
  updateMealSlot: (day: string, slot: 'breakfast' | 'lunch' | 'dinner' | 'snack', name: string, userId?: string) => void;
  addBuyItem: (item: Omit<BuyListItem, 'id' | 'completed'>, userId?: string) => string;
  updateBuyItem: (id: string, item: Partial<BuyListItem>, userId?: string) => void;
  deleteBuyItem: (id: string, userId?: string) => void;
  toggleBuyItem: (id: string, userId?: string) => void;
  /** Put a deleted item back exactly as it was (undo toast). */
  restoreBuyItem: (item: BuyListItem, userId?: string) => void;
  /** Persist a manual order (long-press arrange). First id shows first. */
  reorderBuyItems: (orderedIds: string[], userId?: string) => void;
  addGroceryItem: (item: Omit<GroceryItem, 'id' | 'completed'>, userId?: string) => string;
  updateGroceryItem: (id: string, item: Partial<GroceryItem>, userId?: string) => void;
  deleteGroceryItem: (id: string, userId?: string) => void;
  toggleGroceryItem: (id: string, userId?: string) => void;
  addRoutineEssential: (item: Omit<RoutineEssentialItem, 'id' | 'createdAt' | 'updatedAt'>, userId?: string) => string;
  updateRoutineEssential: (id: string, item: Partial<RoutineEssentialItem>, userId?: string) => void;
  deleteRoutineEssential: (id: string, userId?: string) => void;
  /** Mark purchased: status → Using, last purchased = today, reminder rolls
   *  forward by the repeat cycle (or clears). Returns the updated item. */
  markRoutinePurchased: (id: string, userId?: string) => RoutineEssentialItem | null;
}

export const usePersonalStore = create<PersonalState>()(
  persist(
    (set, get) => ({
      lastPersonalSyncedAt: null,
      setLastPersonalSyncedAt: (iso) => set({ lastPersonalSyncedAt: iso }),
      goals: [],
      notes: [],
      recipes: [],
      buyListItems: [],
      groceryItems: [],
      routineEssentials: [],
      meals: [
        { day: 'Monday', breakfast: 'Overnight oats: Greek yoghurt, fruit, walnuts, peanut butter, seed dose', lunch: 'Rice + rasam + airfryer chicken (double batch) + sautéed cabbage (tiffin)', dinner: 'Reheat chicken + 2 ragi dosa with chutney', snack: 'Roasted chana + nuts (10:45) | Peanuts + seeds (5:30pm)' },
        { day: 'Tuesday', breakfast: 'Dosa + tomato chutney + 1 boiled egg, seed dose', lunch: 'Rice + sambar + airfryer chicken + carrot poriyal (tiffin)', dinner: 'Reheat chicken + fresh chapati', snack: 'Protein smoothie (10:45) | Makhana in ghee + seeds (5:30pm)' },
        { day: 'Wednesday', breakfast: 'Overnight oats: Greek yoghurt, fruit, almonds, peanut butter, seed dose', lunch: 'Rice + dal tadka (double batch) + sautéed cabbage (tiffin)', dinner: 'Reheat dal + ragi dosa with chutney', snack: 'Fruit chaat + peanuts (10:45) | Chana + nuts + yoghurt (5:30pm)' },
        { day: 'Thursday', breakfast: 'Sourdough toast + avocado + peanut butter, seed dose', lunch: 'Rice + tomato pappu + paneer/mushroom curry + beetroot poriyal (tiffin)', dinner: 'Reheat paneer/mushroom curry + aloo-paneer paratha', snack: 'Protein smoothie (10:45) | Chana + nuts + fruit (5:30pm)' },
        { day: 'Friday', breakfast: 'Dosa + chutney + 1 boiled egg, seed dose', lunch: 'Rice + rasam + airfryer chicken + bhindi fry (tiffin)', dinner: 'Reheat chicken + fresh chapati', snack: 'Makhana + nuts (10:45) | Peanuts + seeds (5:30pm)' },
        { day: 'Saturday', breakfast: 'Overnight oats: Greek yoghurt, banana/avocado, walnuts, peanut butter, seed dose', lunch: 'Rice + veg kurma + fish/prawns or chicken + cabbage (tiffin)', dinner: 'Reheat protein + ragi dosa', snack: 'Protein smoothie (10:45) | Chana + nuts + fruit (5:30pm)' },
        { day: 'Sunday', breakfast: 'Sourdough/milk bread + peanut butter + banana, seed dose', lunch: 'Rice + sambar + veg curry + chicken curry (bigger meal)', dinner: 'Reheat chicken + fresh chapati', snack: 'Nuts + seeds trail mix (10:45) | Fruit chaat + yoghurt + prep (5:30pm)' },
      ],
      toggleGoal: (id, userId) => {
        set((state) => {
          const updated = state.goals.map((g) => (g.id === id ? { ...g, completed: !g.completed } : g));
          return { goals: updated };
        });
        const goal = get().goals.find((g) => g.id === id);
        if (goal) {
          enqueueSync('goals', 'create', {
            id: goal.id, user_id: userId || null, title: goal.name,
            is_completed: goal.completed, updated_at: new Date().toISOString(),
          });
        }
      },
      addGoal: (name, userId) => {
        const goal: PersonalGoal = { id: Math.random().toString(36).substring(2, 9), name, completed: false };
        set((state) => ({ goals: [...state.goals, goal] }));
        enqueueSync('goals', 'create', {
          id: goal.id, user_id: userId || null, title: goal.name,
          is_completed: false, updated_at: new Date().toISOString(),
        });
        return goal;
      },
      deleteGoal: (id, userId) => {
        set((state) => ({
          goals: state.goals.filter((g) => g.id !== id),
        }));
        enqueueSync('goals', 'delete', { id, user_id: userId || null });
      },
      addNote: (title, content, userId, folder) => {
        const id = Math.random().toString(36).substring(2, 9);
        const safeTitle = title?.trim() || 'Untitled';
        const newNote: Note = {
          id, title: safeTitle, content,
          date: new Date().toISOString(),
          folder: folder || 'Notes',
          pinned: false,
          deletedAt: null,
        };
        set((state) => ({ notes: [newNote, ...state.notes] }));
        enqueueSync('notes', 'create', {
          id, user_id: userId || null, title: safeTitle, content,
          folder: newNote.folder, pinned: false, deleted_at: null,
          created_at: newNote.date, updated_at: new Date().toISOString(),
        });
        return id;
      },
      deleteNote: (id, userId) => {
        set((state) => ({
          notes: state.notes.filter((n) => n.id !== id),
        }));
        enqueueSync('notes', 'delete', { id, user_id: userId || null });
      },
      updateNote: (id, title, content, userId) => {
        const date = new Date().toISOString();
        patchNoteAndSync(get, set, id, userId, date, (n) => ({ ...n, title, content, date }));
      },
      trashNote: (id, userId) => {
        const now = new Date().toISOString();
        patchNoteAndSync(get, set, id, userId, now, (n) => ({ ...n, deletedAt: now, pinned: false }));
      },
      restoreNote: (id, userId) => {
        const now = new Date().toISOString();
        patchNoteAndSync(get, set, id, userId, now, (n) => ({ ...n, deletedAt: null }));
      },
      purgeNote: (id, userId) => {
        set((state) => ({ notes: state.notes.filter((n) => n.id !== id) }));
        enqueueSync('notes', 'delete', { id, user_id: userId || null });
      },
      toggleNotePinned: (id, userId) => {
        const now = new Date().toISOString();
        patchNoteAndSync(get, set, id, userId, now, (n) => ({ ...n, pinned: !n.pinned }));
      },
      moveNote: (id, folder, userId) => {
        const now = new Date().toISOString();
        patchNoteAndSync(get, set, id, userId, now, (n) => ({ ...n, folder }));
      },
      renameFolder: (oldName, newName, userId) => {
        const now = new Date().toISOString();
        set((state) => ({
          notes: state.notes.map((n) => (n.folder === oldName ? { ...n, folder: newName } : n)),
        }));
        // Folder renames fan out per-note; compactQueue collapses to one op per id.
        const { notes } = get();
        for (const n of notes.filter((x) => x.folder === newName)) {
          enqueueNoteUpdate(n, userId, now);
        }
      },
      addRecipe: (recipe, userId) => {
        const newRecipe: Recipe = {
          ...recipe,
          id: Math.random().toString(36).substring(2, 9),
        };
        set((state) => ({
          recipes: [...state.recipes, newRecipe],
        }));
        enqueueSync('recipes', 'create', {
          id: newRecipe.id, user_id: userId || null, title: newRecipe.title,
          prep_time: parseInt(newRecipe.prepTime) || 0,
          calories: parseInt(newRecipe.calories) || 0,
          ingredients: JSON.stringify(newRecipe.ingredients),
          steps: JSON.stringify(newRecipe.steps),
          updated_at: new Date().toISOString(),
        });
        return newRecipe.id;
      },
      deleteRecipe: (id, userId) => {
        set((state) => ({
          recipes: state.recipes.filter((r) => r.id !== id),
        }));
        enqueueSync('recipes', 'delete', { id, user_id: userId || null });
      },
      updateRecipe: (id, recipe, userId) => {
        set((state) => ({
          recipes: state.recipes.map((r) => (r.id === id ? { ...r, ...recipe } : r)),
        }));
        const updated = get().recipes.find((r) => r.id === id);
        if (updated) {
          enqueueSync('recipes', 'create', {
            id: updated.id, user_id: userId || null, title: updated.title,
            prep_time: parseInt(updated.prepTime) || 0,
            calories: parseInt(updated.calories) || 0,
            ingredients: JSON.stringify(updated.ingredients),
            steps: JSON.stringify(updated.steps),
            updated_at: new Date().toISOString(),
          });
        }
      },
      updateMealSlot: (day, slot, name, userId) => {
        set((state) => ({
          meals: state.meals.map((m) => (m.day === day ? { ...m, [slot]: name } : m)),
        }));
        enqueueSync('diet_plans', 'create', {
          id: `${userId || 'local'}_${day}_${slot}`,
          user_id: userId || null, day, meal_type: slot,
          meal_name: name, updated_at: new Date().toISOString(),
        });
      },
      // --- BUY LIST ---
      addBuyItem: (item, userId) => {
        const id = genId();
        // Newest first by default: a new item outranks everything pending.
        const minPos = get().buyListItems.reduce(
          (min, i) => (i.position !== undefined && i.position < min ? i.position : min),
          0,
        );
        const newItem: BuyListItem = {
          ...item,
          id,
          completed: false,
          createdAt: new Date().toISOString(),
          position: minPos - 1,
        };
        set((state) => ({ buyListItems: [newItem, ...state.buyListItems] }));
        enqueueSync('buy_list_items', 'create', listRow(userId, newItem));
        return id;
      },
      updateBuyItem: (id, item, userId) => {
        set((state) => ({
          buyListItems: state.buyListItems.map((i) => (i.id === id ? { ...i, ...item } : i)),
        }));
        const updated = get().buyListItems.find((i) => i.id === id);
        if (updated) enqueueSync('buy_list_items', 'create', listRow(userId, updated));
      },
      deleteBuyItem: (id, userId) => {
        set((state) => ({
          buyListItems: state.buyListItems.filter((i) => i.id !== id),
        }));
        enqueueSync('buy_list_items', 'delete', { id, user_id: userId || null });
      },
      toggleBuyItem: (id, userId) => {
        set((state) => ({
          buyListItems: state.buyListItems.map((i) =>
            i.id === id ? { ...i, completed: !i.completed } : i
          ),
        }));
        const updated = get().buyListItems.find((i) => i.id === id);
        if (updated) enqueueSync('buy_list_items', 'create', listRow(userId, updated));
      },
      restoreBuyItem: (item, userId) => {
        set((state) =>
          state.buyListItems.some((i) => i.id === item.id)
            ? state
            : { buyListItems: [item, ...state.buyListItems] },
        );
        enqueueSync('buy_list_items', 'create', listRow(userId, item));
      },
      reorderBuyItems: (orderedIds, userId) => {
        const rank = new Map(orderedIds.map((id, index) => [id, index]));
        set((state) => ({
          buyListItems: state.buyListItems.map((i) =>
            rank.has(i.id) ? { ...i, position: rank.get(i.id) } : i,
          ),
        }));
        for (const id of orderedIds) {
          const item = get().buyListItems.find((i) => i.id === id);
          if (item) enqueueSync('buy_list_items', 'create', listRow(userId, item));
        }
      },
      // --- GROCERY LIST ---
      addGroceryItem: (item, userId) => {
        const id = genId();
        const newItem: GroceryItem = { ...item, id, completed: false };
        set((state) => ({ groceryItems: [newItem, ...state.groceryItems] }));
        enqueueSync('grocery_items', 'create', listRow(userId, newItem));
        return id;
      },
      updateGroceryItem: (id, item, userId) => {
        set((state) => ({
          groceryItems: state.groceryItems.map((i) => (i.id === id ? { ...i, ...item } : i)),
        }));
        const updated = get().groceryItems.find((i) => i.id === id);
        if (updated) enqueueSync('grocery_items', 'create', listRow(userId, updated));
      },
      deleteGroceryItem: (id, userId) => {
        set((state) => ({
          groceryItems: state.groceryItems.filter((i) => i.id !== id),
        }));
        enqueueSync('grocery_items', 'delete', { id, user_id: userId || null });
      },
      toggleGroceryItem: (id, userId) => {
        set((state) => ({
          groceryItems: state.groceryItems.map((i) =>
            i.id === id ? { ...i, completed: !i.completed } : i
          ),
        }));
        const updated = get().groceryItems.find((i) => i.id === id);
        if (updated) enqueueSync('grocery_items', 'create', listRow(userId, updated));
      },
      // --- ROUTINE ESSENTIALS ---
      addRoutineEssential: (item, userId) => {
        const id = genId();
        const now = new Date().toISOString();
        const newItem: RoutineEssentialItem = { ...item, id, createdAt: now, updatedAt: now };
        set((state) => ({ routineEssentials: [newItem, ...state.routineEssentials] }));
        enqueueSync('routine_essentials', 'create', routineRow(userId, newItem));
        return id;
      },
      updateRoutineEssential: (id, item, userId) => {
        const now = new Date().toISOString();
        set((state) => ({
          routineEssentials: state.routineEssentials.map((i) =>
            i.id === id ? { ...i, ...item, id: i.id, updatedAt: now } : i
          ),
        }));
        const updated = get().routineEssentials.find((i) => i.id === id);
        if (updated) enqueueSync('routine_essentials', 'create', routineRow(userId, updated));
      },
      deleteRoutineEssential: (id, userId) => {
        set((state) => ({
          routineEssentials: state.routineEssentials.filter((i) => i.id !== id),
        }));
        enqueueSync('routine_essentials', 'delete', { id, user_id: userId || null });
      },
      markRoutinePurchased: (id, userId) => {
        const current = get().routineEssentials.find((i) => i.id === id);
        if (!current) return null;
        const patch = purchasedPatch(current);
        set((state) => ({
          routineEssentials: state.routineEssentials.map((i) =>
            i.id === id ? { ...i, ...patch } : i
          ),
        }));
        const updated = get().routineEssentials.find((i) => i.id === id) ?? null;
        if (updated) enqueueSync('routine_essentials', 'create', routineRow(userId, updated));
        return updated;
      },
    }),
    {
      name: 'meridian-personal-storage',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
