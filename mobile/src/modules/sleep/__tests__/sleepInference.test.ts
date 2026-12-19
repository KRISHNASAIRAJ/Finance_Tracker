/**
 * Automatic sleep tracking — inference of the sleep session from the
 * accelerometer timeline.
 */
import {
  inferSleepSession,
  motionThreshold,
  movingSecondsThreshold,
  inNightWindow,
  inOrAfterWakeStart,
  nightAbsoluteMinute,
  minuteOfDay,
} from '../sleepInference';

import { OPTIONS, at, buildBuckets, buildMovingBuckets, runInference, expectWakeTime, expectFirstWakeUp } from '../testKit/sleepInferenceTestKit';


describe('motionThreshold', () => {
  it('maps the sensitivity to a movement threshold', () => {
    expect(motionThreshold('low')).toBeGreaterThan(motionThreshold('medium'));
    expect(motionThreshold('medium')).toBeGreaterThan(motionThreshold('high'));
    // Travel (car/train/bus) is the least sensitive of all.
    expect(motionThreshold('travel')).toBeGreaterThan(motionThreshold('low'));
  });
});

describe('movingSecondsThreshold', () => {
  it('maps the sensitivity to the sustained movement needed to wake up', () => {
    expect(movingSecondsThreshold('low')).toBeGreaterThan(movingSecondsThreshold('medium'));
    expect(movingSecondsThreshold('medium')).toBeGreaterThan(movingSecondsThreshold('high'));
    expect(movingSecondsThreshold('travel')).toBeGreaterThan(movingSecondsThreshold('low'));
  });
});

describe('travel sensitivity', () => {
  it('sleeps through constant vehicle vibration that medium calls awake all night', () => {
    const start = at(23, 0);
    const startMin = Math.floor(start.getTime() / 60000);
    // 8 h of gentle, constant vibration (s=10 sustained seconds a minute),
    // then a real wake-up (phone picked up) from 07:00.
    const buckets = Array.from({ length: 510 }, (_, i) => {
      const awake = i >= 480;
      return {
        m: startMin + i,
        v: awake ? 1.5 : 0.9,
        s: awake ? 60 : 10,
      };
    });

    const travel = inferSleepSession(buckets, {
      ...OPTIONS,
      sensitivity: 'travel',
      threshold: motionThreshold('travel'),
      movingSeconds: movingSecondsThreshold('travel'),
    });
    expect(travel).not.toBeNull();
    // Bed/wake times are minute-anchored by inference — within a minute.
    expect(Math.abs(travel!.bedTime - at(23, 0).getTime())).toBeLessThanOrEqual(60000);
    expect(Math.abs(travel!.wakeTime - at(7, 0, 1).getTime())).toBeLessThanOrEqual(60000);

    expect(travel!.sleepMinutes).toBeGreaterThanOrEqual(470);

    // The same timeline under medium sensitivity scores zero sleep minutes:
    // every vibrating minute is awake at medium's cutoff, travel or not.
    const medium = inferSleepSession(buckets, OPTIONS);
    expect(medium?.sleepMinutes ?? 0).toBeLessThan(60);
  });
});

describe('inNightWindow', () => {
  it('handles a window that does not wrap midnight', () => {
    expect(inNightWindow(22 * 60, 20 * 60, 23 * 60)).toBe(true);
    expect(inNightWindow(12 * 60, 20 * 60, 23 * 60)).toBe(false);
  });

  it('handles a window that wraps midnight', () => {
    expect(inNightWindow(23 * 60, 21 * 60, 12 * 60)).toBe(true);
    expect(inNightWindow(2 * 60, 21 * 60, 12 * 60)).toBe(true);
    expect(inNightWindow(13 * 60, 21 * 60, 12 * 60)).toBe(false);
  });
});

describe('nightAbsoluteMinute', () => {
  const START = 21 * 60 + 30; // 21:30
  const END = 9 * 60 + 30; // 09:30 (next day)

  it('puts the evening and the morning on one increasing timeline', () => {
    const abs = (m: number) => nightAbsoluteMinute(m, START, END);
    expect(abs(21 * 60 + 39)).toBe(21 * 60 + 39); // evening keeps its value
    expect(abs(23 * 60 + 59)).toBe(23 * 60 + 59);
    expect(abs(2 * 60)).toBe(2 * 60 + 1440); // after midnight = next day
    expect(abs(6 * 60 + 45)).toBe(6 * 60 + 45 + 1440);
    expect(abs(6 * 60 + 45)).toBeGreaterThan(abs(23 * 60 + 59));
  });

  it('leaves a window that does not cross midnight alone', () => {
    expect(nightAbsoluteMinute(22 * 60, 20 * 60, 23 * 60)).toBe(22 * 60);
  });
});

describe('inOrAfterWakeStart', () => {
  // The production night window — it wraps midnight.
  const START = 21 * 60 + 30;
  const END = 9 * 60 + 30;
  const wake = (m: number) => inOrAfterWakeStart(m, 6 * 60 + 30, 7 * 60, START, END);

  it('is true from the wake window on', () => {
    expect(wake(6 * 60 + 45)).toBe(true);
    expect(wake(9 * 60)).toBe(true);
  });

  it('is false in the small hours before the wake window', () => {
    expect(wake(3 * 60)).toBe(false);
  });

  it('is false for EVERY evening minute — the night has only just begun', () => {
    // Regression: the old linear comparison made 22:39 (1359) look "after" the
    // 06:30 wake start (390), so a short evening break ended the night.
    expect(wake(21 * 60 + 39)).toBe(false);
    expect(wake(22 * 60 + 39)).toBe(false);
    expect(wake(23 * 60 + 59)).toBe(false);
  });
});

describe('minuteOfDay', () => {
  it('returns the local minutes since midnight', () => {
    expect(minuteOfDay(at(7, 45).getTime())).toBe(7 * 60 + 45);
  });
});

describe('inferSleepSession', () => {
  it('returns null without any data', () => {
    expect(inferSleepSession([], OPTIONS)).toBeNull();
  });

  it('detects a normal night (phone put down at 22:05, picked up at 06:35)', () => {
    // 22:00 → 08:00, movement while putting the phone down and picking it up.
    // The dawn pickup is a 20-minute gap (06:35–06:54) — long enough to end
    // the night under the 20-minute rule; the stillness after it makes the
    // wake ambiguous (one morning question).
    const dawnGap = Array.from({ length: 20 }, (_, i) => 515 + i);
    const buckets = buildBuckets(at(22, 0), 600, [0, 1, 2, 3, 4, 5, ...dawnGap]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.bedTime).toBe(at(22, 5).getTime());
    expectWakeTime(result, 6, 35, 1);
    expect(result!.durationMin).toBe(8 * 60 + 30);
    expect(result!.interruptions).toBe(0);
    expect(result!.confidence).toBeGreaterThan(0.5);
    expect(result!.ambiguousWake?.gapMinutes).toBe(20);
  });

  it('ignores a daytime nap', () => {
    const buckets = buildBuckets(at(14, 0), 180);
    expect(inferSleepSession(buckets, OPTIONS)).toBeNull();
  });

  it('counts a night wake-up but keeps the bedtime', () => {
    // A five minute break at 02:00 in the middle of the night.
    const dawnGap = Array.from({ length: 20 }, (_, i) => 515 + i);
    const buckets = buildBuckets(at(22, 0), 600, [
      0, 1, 2, 3, 4, 5,
      240, 241, 242, 243, 244,
      ...dawnGap,
    ]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.bedTime).toBe(at(22, 5).getTime());
    expectWakeTime(result, 6, 35, 1);
    expect(result!.interruptions).toBe(1);
  });

  it('rejects a session that is too short', () => {
    const buckets = buildBuckets(at(22, 0), 60);
    expect(inferSleepSession(buckets, OPTIONS)).toBeNull();
  });

  it('ignores movement below the threshold', () => {
    // A tiny bump (0.3 m/s^2) at 03:00 in the middle of the night.
    const buckets = buildBuckets(at(22, 0), 600, [300], 0.05, 0.3);

    const relaxed = inferSleepSession(buckets, OPTIONS);
    expect(relaxed).not.toBeNull();
    expect(relaxed!.bedTime).toBe(at(22, 0).getTime());
    // Nobody touched the phone, so the night lasts until the wake window ends.
    expect(relaxed!.wakeTime).toBe(at(7, 0, 1).getTime());
    expect(relaxed!.interruptions).toBe(0);
  });

  it('absorbs a one-minute blip as a micro-arousal, not a wake-up', () => {
    // A single legacy bump is too short to clear the 5-minute wake-up floor:
    // the windowed scorer absorbs it into sleep and counts a micro-arousal.
    const buckets = buildBuckets(at(22, 0), 600, [300], 0.05, 0.3);
    const sensitive = inferSleepSession(buckets, { ...OPTIONS, threshold: 0.2 });
    expect(sensitive).not.toBeNull();
    expect(sensitive!.wakeTime).toBe(at(7, 0, 1).getTime());
    expect(sensitive!.interruptions).toBe(0);
    expect(sensitive!.microArousals).toBeGreaterThanOrEqual(1);
  });

  it('keeps the wake time at the end of the main sleep stretch', () => {
    // The phone is picked up for 2 minutes at 06:35, then lies still again.
    // Under the 20-minute rule that is a short check, not the wake-up: the
    // night continues to the end of the wake window, with no morning
    // question (the gap is under 5 minutes).
    const buckets = buildBuckets(at(22, 0), 600, [0, 1, 2, 3, 4, 5, 515, 516]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expectWakeTime(result, 7, 0, 1);
    expect(result!.ambiguousWake).toBeUndefined();
  });

  it('does not end the night for a 10-minute dawn phone check, but flags it', () => {
    // 06:35–06:44 on the phone, then still again until 08:00.
    const dawnCheck = Array.from({ length: 10 }, (_, i) => 515 + i);
    const buckets = buildBuckets(at(22, 0), 600, [0, 1, 2, 3, 4, 5, ...dawnCheck]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    // Night continues past the check to the wake-window end…
    expectWakeTime(result, 7, 0, 1);
    // …and the one-time morning question is armed with the merge target.
    expect(result!.ambiguousWake?.gapMinutes).toBe(10);
    expect(result!.ambiguousWake?.gapStartMs).toBe(at(6, 35, 1).getTime());
    expect(result!.ambiguousWake?.stillEndMs).toBe(at(8, 0, 1).getTime());
  });

  it('ends the night for a 25-minute dawn phone use and flags the stillness after', () => {
    const dawnUse = Array.from({ length: 25 }, (_, i) => 515 + i);
    const buckets = buildBuckets(at(22, 0), 600, [0, 1, 2, 3, 4, 5, ...dawnUse]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expectWakeTime(result, 6, 35, 1);
    expect(result!.ambiguousWake?.gapMinutes).toBe(25);
  });

  // --- pillow friendly (the sustained-movement counter) --------------------

  it('ignores a short bump when the phone is under a pillow', () => {
    // A single bump of 10 seconds is not a wake-up.
    const buckets = buildMovingBuckets(at(22, 0), 600, [300], 10);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.interruptions).toBe(0);
    expectWakeTime(result, 7, 0, 1);
  });

  it('counts sustained movement as a wake-up', () => {
    const buckets = buildMovingBuckets(at(22, 0), 600, [300], 60);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.interruptions).toBe(1);
  });

  it('counts a two minute phone check as an interruption and keeps the night', () => {
    // The user wakes up, looks at the phone for two minutes and goes back to
    // sleep — the night must not end there.
    const buckets = buildMovingBuckets(at(22, 0), 600, [240, 241]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.interruptions).toBe(1);
    expectWakeTime(result, 7, 0, 1);
    expect(result!.durationMin).toBe(9 * 60);
  });

  // --- the interruption rules ---------------------------------------------

  it('remembers a 7-minute wake-up instead of asking the user', () => {
    const buckets = buildMovingBuckets(at(22, 0), 600, [240, 241, 242, 243, 244, 245, 246]);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.interruptions).toBe(1);
    expect(result!.wakeUps).toHaveLength(1);
    // The -4..+2 window spreads a 7-minute awake run to ~12 minutes and pulls
    // its start ~2 minutes earlier. That is expected from the windowed scorer.
    expect(result!.wakeUps[0].minutes).toBe(12);
    expectFirstWakeUp(result, 1, 58, 1);
    // The night still ends in the morning, not at the wake-up.
    expectWakeTime(result, 7, 0, 1);
  });

  it('keeps the night going at a gap of more than 10 minutes (long interruption)', () => {
    // A twelve-minute phone check at 02:00 — the user went back to bed at
    // 02:12 and slept until the wake window. The night must not end there.
    const buckets = buildMovingBuckets(
      at(22, 0),
      600,
      Array.from({ length: 12 }, (_, i) => 240 + i)
    );
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.wakeUps).toHaveLength(1);
    expect(result!.wakeUps[0].minutes).toBe(17);
    expectFirstWakeUp(result, 1, 58, 1);
    expectWakeTime(result, 7, 0, 1);
    expect(result!.interruptions).toBe(1);
  });

  it('keeps the night going at a 45 minute mid-night wake-up', () => {
    // 02:00–02:45 awake, back to sleep until the wake window.
    const buckets = buildMovingBuckets(
      at(22, 0),
      600,
      Array.from({ length: 45 }, (_, i) => 240 + i)
    );
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.wakeUps).toHaveLength(1);
    expect(result!.wakeUps[0].minutes).toBe(50);
    expectFirstWakeUp(result, 1, 58, 1);
    expectWakeTime(result, 7, 0, 1);
    expect(result!.interruptions).toBe(1);
  });

  it('ends the night at a gap longer than the interruption cap', () => {
    // Awake from 02:00 to 05:00 — a real get-up, not a phone check.
    const buckets = buildMovingBuckets(
      at(22, 0),
      600,
      Array.from({ length: 180 }, (_, i) => 240 + i)
    );
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    // The night that is reported is the stretch before the long get-up.
    expect(result!.bedTime).toBe(at(22, 0).getTime());
    expectWakeTime(result, 1, 59, 1);
  });

  it('does not count a short rest before the real sleep as bedtime', () => {
    // 22:55–23:09 still (resting with the phone, screen off), 23:10 moving,
    // then asleep until 07:00, phone picked up at 07:00.
    const start = at(22, 55);
    const awake = [15, 16, 17, 490, 491, 492];
    const buckets = buildMovingBuckets(start, 495, awake);
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    expect(result!.bedTime).toBe(at(23, 12).getTime());
  });

  it('treats a minute with the screen interactive as awake, even without movement', () => {
    // 22:00 → 08:00. The phone never moves, but the screen is on at 02:00–02:12.
    const buckets = buildMovingBuckets(at(22, 0), 600, []);
    for (let i = 240; i <= 251; i += 1) {
      buckets[i] = { ...buckets[i], o: 60 };
    }
    const result = runInference(buckets);
    expect(result).not.toBeNull();
    // A screen-on stretch is a wake-up; the night continues afterwards.
    expectWakeTime(result, 7, 0, 1);
    expect(result!.interruptions).toBe(1);
  });
});
