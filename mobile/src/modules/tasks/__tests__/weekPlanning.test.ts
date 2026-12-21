/**
 * weekPlanning tests - the week window and the three reminders.
 */
import { dayKey, eventsOn, reminderLabel, reminderTimes, weekDays, weekStart } from '../weekPlanning';

describe('week planning dates', () => {
  it('finds the Monday of the week', () => {
    // 20 Dec 2026 is a Sunday: its week starts Monday the 14th.
    const start = weekStart(new Date(2026, 11, 20));
    expect(dayKey(start)).toBe('2026-12-14');
    expect(weekDays(start)).toHaveLength(7);
    expect(dayKey(weekDays(start)[6])).toBe('2026-12-20');
  });

  it('arms the three reminders: day before, morning, hour before', () => {
    const now = new Date(2026, 11, 10, 12);
    const at = new Date(2026, 11, 12, 18, 30).toISOString();
    expect(reminderTimes(at, now).map((t) => t.toISOString())).toEqual([
      new Date(2026, 11, 11, 18, 30).toISOString(),
      new Date(2026, 11, 12, 8, 0).toISOString(),
      new Date(2026, 11, 12, 17, 30).toISOString(),
    ]);
  });

  it('drops reminders already past', () => {
    // The same morning, after 8 AM: only the hour-before reminder is left.
    const now = new Date(2026, 11, 12, 9);
    const times = reminderTimes(new Date(2026, 11, 12, 18, 30).toISOString(), now);
    expect(times.map((t) => t.toISOString())).toEqual([
      new Date(2026, 11, 12, 17, 30).toISOString(),
    ]);
  });

  it('groups events by day, earliest first', () => {
    const events = [
      { at: new Date(2026, 11, 12, 18).toISOString() },
      { at: new Date(2026, 11, 12, 9).toISOString() },
      { at: new Date(2026, 11, 13, 9).toISOString() },
    ];
    expect(eventsOn(events, new Date(2026, 11, 12)).map((e) => e.at)).toEqual([
      events[1].at,
      events[0].at,
    ]);
  });

  it('labels each reminder', () => {
    const at = new Date(2026, 11, 12, 18, 30).toISOString();
    expect(reminderLabel(new Date(2026, 11, 11, 18, 30), at)).toBe('1 day before');
    expect(reminderLabel(new Date(2026, 11, 12, 8, 0), at)).toBe('Morning of');
    expect(reminderLabel(new Date(2026, 11, 12, 17, 30), at)).toBe('1 hour before');
  });
});
