/**
 * Shared helpers for the sleep-inference test suites (sleepInference.test.ts
 * and sleepInference.session.test.ts). Kept outside __tests__ so Jest does
 * not pick it up as a suite.
 */
import { inferSleepSession, type SleepInferenceOptions } from '../sleepInference';
import type { MotionBucket } from '../sleepMotion';

const OPTIONS: SleepInferenceOptions = {
  threshold: 0.35,
  sleepStartMin: 21 * 60, // 21:00
  sleepEndMin: 12 * 60, // 12:00
  minSessionMin: 120,
  wakeStartMin: 6 * 60 + 30, // 06:30
  wakeEndMin: 7 * 60, // 07:00
};

/** A Date today at the given local time (dayOffset shifts whole days). */
function at(hour: number, minute = 0, dayOffset = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

const runInference = (buckets: MotionBucket[]) => inferSleepSession(buckets, OPTIONS);

const expectWakeTime = (result: ReturnType<typeof inferSleepSession>, h: number, m: number, s = 0) =>
  expect(result!.wakeTime).toBe(at(h, m, s).getTime());

const expectFirstWakeUp = (result: ReturnType<typeof inferSleepSession>, h: number, m: number, s = 0) =>
  expect(result!.wakeUps[0].startMs).toBe(at(h, m, s).getTime());


/**
 * Build a timeline of `minutes` one-minute buckets starting at `start`.
 * `awake` lists the indexes (relative to the start) that count as movement.
 */
function buildBuckets(
  start: Date,
  minutes: number,
  awake: number[] = [],
  stillValue = 0.05,
  awakeValue = 1.5
): MotionBucket[] {
  const out: MotionBucket[] = [];
  for (let i = 0; i < minutes; i++) {
    const t = start.getTime() + i * 60000;
    out.push({ m: Math.floor(t / 60000), v: awake.includes(i) ? awakeValue : stillValue });
  }
  return out;
}

/**
 * The same timeline, but with the sustained-movement counter the native
 * tracker records (the phone can sit under a pillow).
 */
function buildMovingBuckets(
  start: Date,
  minutes: number,
  awake: number[] = [],
  movingSeconds = 60
): MotionBucket[] {
  const out: MotionBucket[] = [];
  for (let i = 0; i < minutes; i++) {
    const t = start.getTime() + i * 60000;
    const isAwake = awake.includes(i);
    out.push({
      m: Math.floor(t / 60000),
      v: isAwake ? 1.5 : 0.05,
      s: isAwake ? movingSeconds : 0,
    });
  }
  return out;
}

export { OPTIONS, at, buildBuckets, buildMovingBuckets, runInference, expectWakeTime, expectFirstWakeUp };
