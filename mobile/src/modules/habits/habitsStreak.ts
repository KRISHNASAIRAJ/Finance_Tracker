/**
 * Habit streak counters — split from habits.ts; re-exported there.
 */
import { istDayKey, shiftDayKey } from './habitsDates';

/**
 * The all-time longest streak for a habit.
 *
 * `habitStreak` only knows about the CURRENT streak. The home screen shows
 * the best streak ever, which is derivable from the logged days alone — no
 * extra data is stored.
 *
 * @param habitKey  the habit to measure
 * @param loggedDays every IST day key on which the habit WAS ticked
 */
export function habitBestStreak(habitKey: string, loggedDays: string[]): number {
  if (loggedDays.length === 0) return 0;
  const set = new Set(loggedDays);
  let best = 0;
  for (const key of loggedDays) {
    // Only start counting on the first day of a run.
    const prev = shiftDayKey(key, -1);
    if (set.has(prev)) continue;
    let run = 0;
    let cursor = key;
    while (set.has(cursor)) {
      run += 1;
      cursor = shiftDayKey(cursor, 1);
    }
    if (run > best) best = run;
  }
  return best;
}

/**
 * Current streak for a habit: consecutive days (ending today or yesterday)
 * where the habit was ticked. Starts at 0.
 */
export function habitStreak(habitKey: string, logsByDay: (dayKey: string) => string[]): number {
  let streak = 0;
  const today = new Date();
  const day = new Date(today);
  // If today isn't ticked, streak can still be alive counting back from yesterday.
  const todayK = istDayKey(day);
  if (!logsByDay(todayK).includes(habitKey)) {
    day.setDate(day.getDate() - 1);
  }
  for (let guard = 0; guard < 365; guard++) {
    const k = istDayKey(day);
    if (logsByDay(k).includes(habitKey)) {
      streak += 1;
      day.setDate(day.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}
