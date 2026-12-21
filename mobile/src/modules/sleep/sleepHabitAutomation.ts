/**
 * sleepHabitAutomation — ticks the sleep habits from a logged night.
 *
 * Rules (decided with the user):
 * - "Sleep 6–7 hours" ticks when the night lasted at least 6 hours.
 * - "Sleep by 11 PM" ticks when the bedtime was between 18:00 and 23:00.
 * Habits are only ever ADDED here (never unticked): a manual untick stays.
 */
import { useHabitStore } from '../habits/store';

export const SLEEP_HOURS_HABIT = 'sleep_6_7';
export const SLEEP_BY_11_HABIT = 'sleep_by_11';
/** Minimum hours for the sleep-hours habit to tick. */
export const MIN_SLEEP_HOURS = 6;

const pad = (n: number) => String(n).padStart(2, '0');

/** Hours between two ISO timestamps (kept local to avoid a store cycle). */
function nightHours(entry: { startTime: string; endTime: string }): number {
  const ms = new Date(entry.endTime).getTime() - new Date(entry.startTime).getTime();
  return Math.max(0, ms / 3600000);
}

/** Local calendar day key (YYYY-MM-DD) of an ISO timestamp. */
export function dayKeyOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Which habits a night earns. Pure, so it is easy to test. */
export function sleepHabitTicks(entry: { startTime: string; endTime: string }): string[] {
  const ticks: string[] = [];
  if (nightHours(entry) >= MIN_SLEEP_HOURS) ticks.push(SLEEP_HOURS_HABIT);

  const bed = new Date(entry.startTime);
  const minutes = bed.getHours() * 60 + bed.getMinutes();
  // Evening bedtime only: a nap at 2 PM is not "sleep by 11".
  if (minutes >= 18 * 60 && minutes <= 23 * 60) ticks.push(SLEEP_BY_11_HABIT);
  return ticks;
}

/**
 * Tick the earned habits on the wake-up day. Idempotent: an already ticked
 * habit is left alone (toggling would untick it).
 */
export function applySleepHabitTicks(
  entry: { startTime: string; endTime: string },
  userId?: string,
): void {
  const ticks = sleepHabitTicks(entry);
  if (ticks.length === 0) return;
  const day = dayKeyOf(entry.endTime);
  const state = useHabitStore.getState();
  const done = state.days.find((d) => d.day === day)?.habits ?? [];
  for (const habit of ticks) {
    if (!done.includes(habit)) state.toggleHabit(day, habit, userId);
  }
}
