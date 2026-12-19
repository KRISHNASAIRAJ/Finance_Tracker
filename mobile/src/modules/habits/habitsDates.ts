/**
 * Habit date-key utilities (IST day keys, month keys, shifting) — split
 * from habits.ts; re-exported there so existing imports keep working.
 */

/**
 * IST calendar day key (YYYY-MM-DD) for a Date or ISO string.
 * Pure UTC math — correct from any runtime timezone (device or CI server).
 */
export function istDayKey(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function todayKey(): string {
  return istDayKey(new Date());
}

/** All day-keys between two day keys inclusive (ISO order). */
export function dayRange(fromKey: string, toKey: string): string[] {
  const out: string[] = [];
  const start = new Date(`${fromKey}T00:00:00Z`).getTime();
  const end = new Date(`${toKey}T00:00:00Z`).getTime();
  if (isNaN(start) || isNaN(end) || end < start) return out;
  for (let t = start; t <= end; t += 86400000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

function parseMonthKey(monthKey: string): [number, number] {
  const [y, m] = monthKey.split('-').map(Number);
  return [y, m];
}

/** Number of days in a month key "YYYY-MM". */
export function daysInMonth(monthKey: string): number {
  const [y, m] = parseMonthKey(monthKey);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

/** Month key of a day key. */
export function monthOf(dayKey: string): string {
  return dayKey.slice(0, 7);
}

/** Shift a month key by n months. */
export function shiftMonth(monthKey: string, n: number): string {
  const [y, m] = parseMonthKey(monthKey);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Month display label: "September 2026". */
export function monthLabel(monthKey: string): string {
  const [y, m] = parseMonthKey(monthKey);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

/** Shift an IST day key (YYYY-MM-DD) by n days. */
export function shiftDayKey(dayKey: string, n: number): string {
  const t = new Date(`${dayKey}T00:00:00Z`).getTime() + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
