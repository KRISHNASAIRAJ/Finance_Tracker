export { istDayKey, todayKey, shiftDayKey, dayRange, daysInMonth, monthOf, shiftMonth, monthLabel } from './habitsDates';
export { habitBestStreak, habitStreak } from './habitsStreak';
/**
 * habits — canonical habit definitions + date/streak/progress helpers.
 * Pure functions, no imports — safe for Jest and the web mirror.
 */

export interface HabitDef {
  key: string;
  label: string;
  emoji: string;
}

/** The 10 canonical habits (default set — user can long-press to edit). */
export const HABITS: HabitDef[] = [
  { key: 'sleep_6_7', label: 'Sleep 6–7 hours', emoji: '💤' },
  { key: 'cook_meals', label: 'Cook meals for the day', emoji: '🥗' },
  { key: 'eat_fruit', label: 'Eat a fruit', emoji: '🍎' },
  { key: 'no_junk', label: 'No junk food', emoji: '🚫' },
  { key: 'water_3l', label: 'Drink 3L water', emoji: '💧' },
  { key: 'sleep_by_11', label: 'Sleep by 11 PM', emoji: '🌙' },
  { key: 'chia_seeds', label: 'Take chia / tukmaria seeds', emoji: '🌱' },
  { key: 'learn_topic', label: 'Learn 1 topic (skillset)', emoji: '📚' },
  { key: 'read_or_watch', label: 'Read 1 page / watch useful video', emoji: '📖' },
  { key: 'plan_tomorrow', label: "Plan tomorrow's tasks", emoji: '🗒️' },
];

export const HABIT_KEYS: string[] = HABITS.map((h) => h.key);

/**
 * Effective habit list: user overrides (label/emoji edits, added habits)
 * layered over the canonical set, order preserved. Invalid entries dropped.
 */
export function effectiveHabits(overrides: HabitDef[] | null | undefined): HabitDef[] {
  if (!overrides || overrides.length === 0) return HABITS;
  const out: HabitDef[] = [];
  for (const o of overrides) {
    if (!o || typeof o.key !== 'string' || !o.key) continue;
    out.push({
      key: o.key,
      label: typeof o.label === 'string' && o.label.trim() ? o.label.trim() : 'Untitled habit',
      emoji: typeof o.emoji === 'string' && o.emoji ? o.emoji : '⭐',
    });
  }
  return out;
}

/** Day completion ratio 0–1 (ticked / total habits) against a habit set. */
export function dayProgress(ticked: string[], habitsList: HabitDef[] = HABITS): number {
  if (habitsList.length === 0) return 0;
  const keys = habitsList.map((h) => h.key);
  const valid = ticked.filter((k) => keys.includes(k));
  return Math.min(1, valid.length / habitsList.length);
}

/** Parse a stored habits JSON string safely into a key set. */
export function parseHabits(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((k) => typeof k === 'string');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

/** Percent label like "70%" — matches the Notion daily percentage column. */
export function dayPercent(ticked: string[], habitsList: HabitDef[] = HABITS): string {
  return `${Math.round(dayProgress(ticked, habitsList) * 100)}%`;
}

/** 10-segment progress bar like the Notion tracker: ⬛⬛⬜⬜… 30% */
export function progressBlocks(ticked: string[], habitsList: HabitDef[] = HABITS): string {
  const filled = Math.round(dayProgress(ticked, habitsList) * 10);
  return '⬛'.repeat(filled) + '⬜'.repeat(10 - filled) + ` ${Math.round(dayProgress(ticked, habitsList) * 100)}%`;
}
