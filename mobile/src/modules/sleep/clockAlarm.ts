/**
 * clockAlarm - the sleep card's alarm schedule and what it sends to the
 * phone's Clock app.
 *
 * Two repeating alarms cover the week: Mon-Wed and Thu-Sun, each with its
 * own time. Days are Android Calendar weekday constants (1 = Sunday … 7 =
 * Saturday) because that is what AlarmClock.EXTRA_DAYS expects.
 *
 * Pure: no native calls here (see services/clockAlarm.ts), so the plan and
 * the next-alarm math are unit-testable.
 */

export type ClockAlarmGroupKey = 'monTueWed' | 'rest';

export interface ClockAlarmGroup {
  hour: number;
  minute: number;
  enabled: boolean;
}

export interface ClockAlarmState {
  /** Monday, Tuesday, Wednesday - one alarm. */
  monTueWed: ClockAlarmGroup;
  /** Thursday, Friday, Saturday, Sunday - the other. */
  rest: ClockAlarmGroup;
  /** Key of the schedule last written to the Clock app (null = not yet). */
  lastSyncedKey: string | null;
}

/** One alarm to create in the Clock app. */
export interface ClockAlarmIntent {
  hour: number;
  minute: number;
  /** Calendar weekday constants; empty = every day. */
  days: number[];
  label: string;
}

export interface ClockAlarmGroupDef {
  key: ClockAlarmGroupKey;
  /** Spoken name ("Mon to Wed"). */
  name: string;
  /** Two-letter day chips, in week order. */
  shortDays: string[];
  /** Calendar weekday constants for the days in this group. */
  days: number[];
  /** Alarm label shown in the Clock app. */
  label: string;
}

export const CLOCK_ALARM_GROUPS: readonly ClockAlarmGroupDef[] = [
  {
    key: 'monTueWed',
    name: 'Mon to Wed',
    shortDays: ['Mo', 'Tu', 'We'],
    days: [2, 3, 4],
    label: 'Meridian · Mon–Wed',
  },
  {
    key: 'rest',
    name: 'Thu to Sun',
    shortDays: ['Th', 'Fr', 'Sa', 'Su'],
    days: [5, 6, 7, 1],
    label: 'Meridian · Thu–Sun',
  },
];

export const DEFAULT_CLOCK_ALARM: ClockAlarmState = {
  monTueWed: { hour: 6, minute: 30, enabled: true },
  rest: { hour: 7, minute: 0, enabled: true },
  lastSyncedKey: null,
};

/** "6:30 AM" */
export function formatAlarmTime(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(minute).padStart(2, '0')} ${ampm}`;
}

/**
 * A stable key of the schedule. Stored after a successful write to the Clock
 * app; any later edit changes the key, which brings the "Set in Clock" action
 * back (the platform has no API to delete an alarm, so we never re-send the
 * same schedule twice and pile up duplicates).
 */
export function clockAlarmKey(state: ClockAlarmState): string {
  return CLOCK_ALARM_GROUPS.map((g) => {
    const group = state[g.key];
    return `${g.key}:${group.hour}:${group.minute}:${group.enabled ? 1 : 0}`;
  }).join('|');
}

/** The alarms to create in the Clock app - enabled groups only. */
export function clockAlarmPlan(state: ClockAlarmState): ClockAlarmIntent[] {
  return CLOCK_ALARM_GROUPS.filter((g) => state[g.key].enabled).map((g) => ({
    hour: state[g.key].hour,
    minute: state[g.key].minute,
    days: [...g.days],
    label: g.label,
  }));
}

/** Calendar weekday constant → JS Date#getDay() (0 = Sunday). */
function jsWeekday(calendarDay: number): number {
  return calendarDay === 1 ? 0 : calendarDay - 1;
}

/** The next time any enabled alarm will ring, or null when all are off. */
export function nextAlarmAt(state: ClockAlarmState, now: Date = new Date()): Date | null {
  let best: Date | null = null;
  for (const g of CLOCK_ALARM_GROUPS) {
    const group = state[g.key];
    if (!group.enabled) continue;
    const days = g.days.map(jsWeekday);
    for (let offset = 0; offset <= 7; offset++) {
      const candidate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        group.hour,
        group.minute,
        0,
        0
      );
      if (candidate.getTime() <= now.getTime()) continue;
      if (!days.includes(candidate.getDay())) continue;
      if (!best || candidate.getTime() < best.getTime()) best = candidate;
      break;
    }
  }
  return best;
}
