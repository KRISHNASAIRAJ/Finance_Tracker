/**
 * sleepHabitAutomation — a logged night auto-ticks the sleep habits.
 */
jest.mock('../../habits/store', () => {
  const state = {
    days: [] as Array<{ day: string; habits: string[] }>,
    toggleHabit: jest.fn((day: string, habit: string) => {
      const existing = state.days.find((d) => d.day === day);
      if (existing) existing.habits = [...existing.habits, habit];
      else state.days.push({ day, habits: [habit] });
    }),
  };
  return { useHabitStore: { getState: () => state } };
});

import { useHabitStore } from '../../habits/store';
import { applySleepHabitTicks, dayKeyOf, sleepHabitTicks, SLEEP_BY_11_HABIT, SLEEP_HOURS_HABIT } from '../sleepHabitAutomation';

const night = (bed: string, wake: string) => ({ startTime: bed, endTime: wake });

beforeEach(() => {
  const state = useHabitStore.getState() as any;
  state.days.length = 0;
  state.toggleHabit.mockClear();
});

describe('sleepHabitTicks', () => {
  it('ticks the hours habit from 6 hours up', () => {
    expect(sleepHabitTicks(night('2026-12-16T23:00:00', '2026-12-17T05:00:00'))).toContain(SLEEP_HOURS_HABIT);
    expect(sleepHabitTicks(night('2026-12-16T23:00:00', '2026-12-17T04:59:00'))).not.toContain(SLEEP_HOURS_HABIT);
  });

  it('ticks "sleep by 11" only for an evening bedtime up to 23:00', () => {
    expect(sleepHabitTicks(night('2026-12-16T22:40:00', '2026-12-17T06:30:00'))).toContain(SLEEP_BY_11_HABIT);
    expect(sleepHabitTicks(night('2026-12-16T23:30:00', '2026-12-17T07:00:00'))).not.toContain(SLEEP_BY_11_HABIT);
    // An afternoon nap is never "sleep by 11".
    expect(sleepHabitTicks(night('2026-12-16T14:00:00', '2026-12-16T15:30:00'))).not.toContain(SLEEP_BY_11_HABIT);
  });
});

describe('applySleepHabitTicks', () => {
  it('ticks on the wake-up day and never re-toggles', () => {
    const entry = night('2026-12-16T22:30:00', '2026-12-17T06:45:00');
    expect(dayKeyOf(entry.endTime)).toBe('2026-12-17');
    applySleepHabitTicks(entry, 'u1');
    applySleepHabitTicks(entry, 'u1');
    const state = useHabitStore.getState() as any;
    expect(state.toggleHabit).toHaveBeenCalledTimes(2); // one per earned habit, once
    expect(state.days[0]).toEqual({ day: '2026-12-17', habits: [SLEEP_HOURS_HABIT, SLEEP_BY_11_HABIT] });
  });
});
