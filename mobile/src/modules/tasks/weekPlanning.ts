/**
 * weekPlanning - a week's tasks and events with the three reminders that
 * matter: the day before, that morning, and an hour before.
 *
 * Pure date maths, so the screen and the notification scheduler agree and
 * the rules can be unit tested without a phone.
 */

/** One planned task or event. */
export interface WeekPlanEvent {
  id: string;
  title: string;
  place: string;
  /** The event's start, ISO. */
  at: string;
  notes: string;
  createdAt: string;
}

/** 8 AM of the event's own day (the "morning of" reminder). */
function morningOf(at: Date): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate(), 8, 0, 0, 0);
}

/**
 * The reminders for one event: 1 day before, that morning, 1 hour before.
 * Ones already past, at or after the event, or equal to each other are
 * dropped - an event tonight should not arm a "morning of" in the past.
 */
export function reminderTimes(atIso: string, now: Date = new Date()): Date[] {
  const at = new Date(atIso);
  if (isNaN(at.getTime())) return [];
  const wanted = [
    new Date(at.getTime() - 24 * 60 * 60 * 1000),
    morningOf(at),
    new Date(at.getTime() - 60 * 60 * 1000),
  ];
  const out: Date[] = [];
  for (const t of wanted) {
    if (t.getTime() <= now.getTime() || t.getTime() >= at.getTime()) continue;
    if (out.some((o) => o.getTime() === t.getTime())) continue;
    out.push(t);
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

/** "1 day before" / "Morning of" / "1 hour before", for the reminder list. */
export function reminderLabel(t: Date, atIso: string): string {
  const at = new Date(atIso);
  const hours = Math.round((at.getTime() - t.getTime()) / 3_600_000);
  if (hours >= 20) return '1 day before';
  if (t.getHours() === 8 && t.getMinutes() === 0) return 'Morning of';
  return '1 hour before';
}

/** The Monday 00:00 of the week that contains `d`. */
export function weekStart(d: Date): Date {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const sinceMonday = (day.getDay() + 6) % 7;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - sinceMonday);
}

/** The seven days of the week that starts at `start`. */
export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return d;
  });
}

/** A day key shared by an event and a day chip: local YYYY-MM-DD. */
export function dayKey(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Events on one day, earliest first. */
export function eventsOn<T extends { at: string }>(events: T[], day: Date): T[] {
  const key = dayKey(day);
  return events
    .filter((e) => dayKey(e.at) === key)
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}
