/**
 * The sleep card's clock alarm: the two weekly groups, the plan sent to the
 * Clock app, the next ring time and the store round-trip.
 */
import {
  CLOCK_ALARM_GROUPS,
  DEFAULT_CLOCK_ALARM,
  clockAlarmKey,
  clockAlarmPlan,
  formatAlarmTime,
  nextAlarmAt,
  type ClockAlarmState,
} from '../clockAlarm';
import { useSleepStore } from '../store';

const state = (patch: Partial<ClockAlarmState> = {}): ClockAlarmState => ({
  monTueWed: { ...DEFAULT_CLOCK_ALARM.monTueWed, hour: 6, minute: 30, enabled: true },
  rest: { ...DEFAULT_CLOCK_ALARM.rest, hour: 7, minute: 0, enabled: true },
  lastSyncedKey: null,
  ...patch,
});

// 14 Dec 2026 is a Monday; 17 Dec is Thursday.
const mon = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
const thu = (h: number, m = 0) => new Date(2026, 11, 17, h, m);

describe('clock alarm groups', () => {
  it('covers the week with Mon-Wed and Thu-Sun (Calendar day constants)', () => {
    expect(CLOCK_ALARM_GROUPS.map((g) => g.key)).toEqual(['monTueWed', 'rest']);
    expect(CLOCK_ALARM_GROUPS[0].days).toEqual([2, 3, 4]); // Mon Tue Wed
    expect(CLOCK_ALARM_GROUPS[1].days).toEqual([5, 6, 7, 1]); // Thu Fri Sat Sun
  });

  it('formats a time as a 12-hour clock label', () => {
    expect(formatAlarmTime(6, 30)).toBe('6:30 AM');
    expect(formatAlarmTime(0, 5)).toBe('12:05 AM');
    expect(formatAlarmTime(12, 0)).toBe('12:00 PM');
    expect(formatAlarmTime(23, 59)).toBe('11:59 PM');
  });
});

describe('clockAlarmPlan', () => {
  it('sends only the enabled groups, with their days and labels', () => {
    expect(clockAlarmPlan(state())).toEqual([
      { hour: 6, minute: 30, days: [2, 3, 4], label: 'Meridian · Mon–Wed' },
      { hour: 7, minute: 0, days: [5, 6, 7, 1], label: 'Meridian · Thu–Sun' },
    ]);
    expect(clockAlarmPlan(state({ rest: { hour: 7, minute: 0, enabled: false } }))).toHaveLength(1);
    expect(
      clockAlarmPlan(
        state({
          monTueWed: { hour: 6, minute: 30, enabled: false },
          rest: { hour: 7, minute: 0, enabled: false },
        })
      )
    ).toEqual([]);
  });
});

describe('clockAlarmKey', () => {
  it('changes when a time or a switch changes', () => {
    const base = clockAlarmKey(state());
    expect(clockAlarmKey(state())).toBe(base);
    expect(clockAlarmKey(state({ monTueWed: { hour: 6, minute: 45, enabled: true } }))).not.toBe(base);
    expect(clockAlarmKey(state({ rest: { hour: 7, minute: 0, enabled: false } }))).not.toBe(base);
  });
});

describe('nextAlarmAt', () => {
  it('picks the earliest enabled alarm, today when still ahead', () => {
    expect(nextAlarmAt(state(), mon(5))).toEqual(mon(6, 30));
    // 6:30 passed, the 7:00 Thu-Sun alarm does not run on Monday: next is Tuesday 6:30.
    expect(nextAlarmAt(state(), mon(6, 45))).toEqual(new Date(2026, 11, 15, 6, 30));
  });

  it('finds a same-day rest alarm', () => {
    // Thursday 6:45: the Mon-Wed alarm is over, Thursday's 7:00 alarm is next.
    expect(nextAlarmAt(state(), thu(6, 45))).toEqual(thu(7));
  });

  it('skips a disabled group', () => {
    // Thursday with only the Mon-Wed alarm on: the next one is Monday.
    expect(nextAlarmAt(state({ rest: { hour: 7, minute: 0, enabled: false } }), thu(8))).toEqual(
      new Date(2026, 11, 21, 6, 30)
    );
  });

  it('is null when every alarm is off', () => {
    expect(
      nextAlarmAt(
        state({
          monTueWed: { hour: 6, minute: 30, enabled: false },
          rest: { hour: 7, minute: 0, enabled: false },
        }),
        mon(1)
      )
    ).toBeNull();
  });
});

describe('sleep store clock alarm', () => {
  beforeEach(() => {
    useSleepStore.setState({ clockAlarm: { ...DEFAULT_CLOCK_ALARM } });
  });

  it('edits a group and invalidates the last sync', () => {
    useSleepStore.getState().markClockAlarmsSynced('abc');
    useSleepStore.getState().setClockAlarmGroup('rest', { hour: 7, minute: 15 });
    const alarm = useSleepStore.getState().clockAlarm;
    expect(alarm.rest).toEqual({ hour: 7, minute: 15, enabled: true });
    expect(alarm.lastSyncedKey).toBeNull();
  });

  it('marks the current schedule as sent', () => {
    useSleepStore.getState().markClockAlarmsSynced('abc');
    expect(useSleepStore.getState().clockAlarm.lastSyncedKey).toBe('abc');
  });
});
