/**
 * Automatic sleep tracking — session-level inference: current stillness,
 * night grouping, the manual bedtime anchor, evening breaks and wake-up
 * details. Split from sleepInference.test.ts (shared helpers in
 * ../testKit/sleepInferenceTestKit.ts).
 */
import { inferSleepSession, nightKeyForMinute, currentStillness } from '../sleepInference';
import { OPTIONS, at, buildBuckets, buildMovingBuckets, expectWakeTime, expectFirstWakeUp } from '../testKit/sleepInferenceTestKit';

describe('currentStillness', () => {
  it('measures how long the phone has not moved', () => {
    const buckets = buildBuckets(at(22, 0), 60, [0, 1]);
    const streak = currentStillness(buckets, 0.35);
    expect(streak).not.toBeNull();
    expect(streak!.minutes).toBe(58);
    expect(streak!.sinceMs).toBe(at(22, 2).getTime());
  });

  it('returns null while the phone is moving', () => {
    const buckets = buildBuckets(at(22, 0), 60, [0, 1, 59]);
    expect(currentStillness(buckets, 0.35)).toBeNull();
  });

  it('uses the sustained-movement counter when it is available', () => {
    // The phone moved for 10 seconds in the last minute — not a wake-up.
    const buckets = buildMovingBuckets(at(22, 0), 60, [59], 10);
    const streak = currentStillness(buckets, 0.35);
    expect(streak).not.toBeNull();
    expect(streak!.minutes).toBe(60);
  });
});

/** Production night window — the regression below happened with this one. */
const REAL_WINDOW: SleepInferenceOptions = {
  ...OPTIONS,
  sleepStartMin: 21 * 60 + 30, // 21:30
  sleepEndMin: 9 * 60 + 30, // 09:30
};

describe('night grouping (daytime must never become sleep)', () => {
  it('assigns daytime buckets to no night and post-midnight ones to the previous night', () => {
    expect(nightKeyForMinute(Math.floor(at(14, 0).getTime() / 60000), 21 * 60 + 30, 9 * 60 + 30)).toBeNull();
    const evening = nightKeyForMinute(Math.floor(at(22, 0).getTime() / 60000), 21 * 60 + 30, 9 * 60 + 30);
    const afterMidnight = nightKeyForMinute(Math.floor(at(2, 0, 1).getTime() / 60000), 21 * 60 + 30, 9 * 60 + 30);
    expect(afterMidnight).toBe(evening);
  });

  it('rejects a long morning still stretch as a bed time', () => {
    // 07:00–09:30 is 150 still minutes inside the window tail — long enough
    // to pass the duration minimum, but it is not sleep onset.
    const buckets = buildBuckets(at(7, 0), 150);
    expect(inferSleepSession(buckets, REAL_WINDOW)).toBeNull();
  });

  it('rejects the 8:32 am → 10:31 pm "13h 59m" false session', () => {
    // Phone left still on a desk from mid-morning until late evening. The old
    // whole-buffer inference merged the night-window tail (08:32–09:30) with
    // the next evening (21:30–22:31) into one fictitious ~14 h night.
    const buckets = buildBuckets(at(8, 32), 840); // 08:32 → 22:31, all still
    expect(inferSleepSession(buckets, REAL_WINDOW)).toBeNull();
  });

  it('still detects a real night when a still evening follows it', () => {
    // Yesterday 23:00 → today 07:00 is a real night; today 21:30 → 22:31 is
    // just the phone lying on the desk. The latest night yields no session, so
    // inference must fall through to the real one instead of merging them.
    const night = buildBuckets(at(23, 0, -1), 480); // 23:00 → 07:00
    const evening = buildBuckets(at(21, 30), 62); // 21:30 → 22:31
    const result = inferSleepSession([...evening, ...night], REAL_WINDOW);
    expect(result).not.toBeNull();
    // The last bucket is 06:59 (a 480-minute timeline from 23:00 ends there),
    // so the night is 23:00 → 06:59, not 23:00 → 07:00.
    expect(result!.bedTime).toBe(at(23, 0, -1).getTime());
    expectWakeTime(result, 6, 59);
    expect(result!.durationMin).toBe(8 * 60 - 1);
  });
});

/** "Going to bed" must start tracking — and the logged night — at the tap. */
describe('manual bedtime anchor (Going to bed)', () => {
  it('anchors bedtime to the tap even before the night window opens', () => {
    // Bed at 20:00 (window opens 21:30), phone put down at 20:30, up at 07:00.
    // Without the anchor the bedtime would be pushed to 21:30 by the window
    // clipping and the first 90 minutes would be lost.
    const bedMs = at(20, 0).getTime();
    const buckets = buildBuckets(at(20, 30), 631); // 20:30 → 07:00, all still
    const result = inferSleepSession(buckets, { ...REAL_WINDOW, manualBedtimeMs: bedMs });
    expect(result).not.toBeNull();
    expect(result!.bedTime).toBe(bedMs);
    expectWakeTime(result, 7, 0, 1); // 07:00 the next day
    expect(result!.durationMin).toBe(11 * 60);
  });

  it('does not extend an implausible span just because a bedtime was tapped', () => {
    // A confirmed bedtime at 08:32 with the phone still until 22:31 is still a
    // nonsensical ~14 h "sleep" — the motion-derived night must fail first, so
    // the anchor can never resurrect the old bug.
    const buckets = buildBuckets(at(8, 32), 840);
    expect(
      inferSleepSession(buckets, { ...REAL_WINDOW, manualBedtimeMs: at(8, 32).getTime() })
    ).toBeNull();
  });

  it('keeps inferring a bedtime from motion when no bedtime was tapped', () => {
    const buckets = buildBuckets(at(23, 0, -1), 480); // 23:00 → 06:59
    const result = inferSleepSession(buckets, REAL_WINDOW);
    expect(result!.bedTime).toBe(at(23, 0, -1).getTime());
  });
});

/**
 * Regression: a short break in the EVENING must never end the night.
 *
 * The user's report: "it started at 9:39 PM and at 10:39 PM it ended like
 * morning". A one-minute wake-up at 22:39 was fed to the wake detector, whose
 * linear minute-of-day comparison (1359 >= wakeStart 390) called it "morning"
 * and logged a 60-minute night — accepted by the hourly live backup (min 30
 * min) even though the full auto-save path would reject it (min 120 min).
 */
describe('evening breaks belong to the night', () => {
  // 21:39 phone put down; index 60 = 22:39 (the break); 561-565 = 07:00-07:04.
  const bed = at(21, 39);
  const indices = (...extra: number[]) => [0, ...extra, 561, 562, 563, 564, 565];
  const buckets = (awake: number[]) => buildMovingBuckets(bed, 566, awake);

  it('counts a one-minute evening break as an interruption and keeps sleeping', () => {
    const result = inferSleepSession(buckets(indices(60)), REAL_WINDOW);
    expect(result).not.toBeNull();
    expect(result!.bedTime).toBe(bed.getTime());
    // The night ends at the real morning pick-up, NOT at 22:39.
    expectWakeTime(result, 6, 59, 1);
    expect(result!.durationMin).toBe(9 * 60 + 20);
    expect(result!.interruptions).toBe(1);
  });

  it('does the same for the live-backup threshold (min 30 min)', () => {
    // Mirrors sleepLiveSync, which accepts partial nights from 30 minutes.
    const result = inferSleepSession(buckets(indices(60)), {
      ...REAL_WINDOW,
      minSessionMin: 30,
    });
    expect(result).not.toBeNull();
    expectWakeTime(result, 6, 59, 1);
    expect(result!.durationMin).toBeGreaterThan(8 * 60);
  });

  it('remembers a 10-minute evening break and keeps sleeping', () => {
    const break10 = Array.from({ length: 10 }, (_, i) => 60 + i); // 22:39-22:48
    const result = inferSleepSession(buckets(indices(...break10)), REAL_WINDOW);
    expect(result).not.toBeNull();
    expectWakeTime(result, 6, 59, 1);
    expect(result!.interruptions).toBe(1);
    expect(result!.wakeUps).toHaveLength(1);
    expect(result!.wakeUps[0].minutes).toBe(15);
    expectFirstWakeUp(result, 22, 37);
  });

  it('still ends the night at a real movement in the morning wake window', () => {
    const result = inferSleepSession(buckets(indices(60)), REAL_WINDOW);
    expectWakeTime(result, 6, 59, 1);
    // A movement at 06:45 (index 546) is the wake-up.
    const late = buildMovingBuckets(bed, 566, [0, 60, 546, 547]);
    const withLate = inferSleepSession(late, REAL_WINDOW);
    expect(withLate!.wakeTime).toBe(at(6, 45, 1).getTime());
  });

  it('keeps the manual "Going to bed" anchor with an evening break', () => {
    const result = inferSleepSession(buckets(indices(60)), {
      ...REAL_WINDOW,
      manualBedtimeMs: bed.getTime(),
    });
    expect(result!.bedTime).toBe(bed.getTime());
    expectWakeTime(result, 6, 59, 1);
  });
});

/** The "remember it" data: every gap is kept with its own length and time. */
describe('wake-up details', () => {
  const bed = at(21, 39);
  // A 3-minute break at 22:39 (i=60) and a 22-minute break at 02:00 (i=261).
  const awake = [
    0,
    60, 61, 62,
    ...Array.from({ length: 22 }, (_, i) => 261 + i),
    561, 562, 563, 564, 565,
  ];

  it('records both wake-ups with minutes and start times', () => {
    const result = inferSleepSession(buildMovingBuckets(bed, 566, awake), REAL_WINDOW);
    expect(result).not.toBeNull();
    expect(result!.interruptions).toBe(2);
    expect(result!.wakeUps).toHaveLength(2);
    // The windowed score spreads each awake run, so lengths are >= the raw
    // break and start times can be a couple of minutes earlier.
    expect(result!.wakeUps[0].minutes).toBeGreaterThanOrEqual(3);
    expect(result!.wakeUps[1].minutes).toBeGreaterThanOrEqual(22);
    expect(result!.wakeUps[0].startMs).toBeLessThanOrEqual(at(22, 39).getTime());
    expect(result!.wakeUps[1].startMs).toBeLessThanOrEqual(at(2, 0, 1).getTime());
    // The new scoring metadata is always present for tuning.
    expect(result!.cutoffUsed).toBeGreaterThan(0);
    expect(result!.sleepMinutes).toBeGreaterThan(0);
    expect(result!.unknownMinutes).toBe(0);
    expect(typeof result!.microArousals).toBe('number');
    // Neither break ended the night.
    expectWakeTime(result, 6, 59, 1);
  });

  it('lets a gap over 15 minutes be recognised as a long wake-up', () => {
    const result = inferSleepSession(buildMovingBuckets(bed, 566, awake), REAL_WINDOW);
    expect(result!.wakeUps.some((w) => w.minutes > 15)).toBe(true);
  });
});
