/**
 * Clock + Sleep + Sleep-only home-screen widgets — the payload pushed to the
 * native widgets.
 */
import {
  computeSleepWidgetPayload,
  computeStageSegments,
  lastNightBuckets,
  latestSleepEntry,
} from '../../../services/sleepWidget';
import type { MotionBucket } from '../sleepMotion';

const START = 21 * 60 + 30; // 21:30
const END = 9 * 60 + 30; // 09:30
const NOW_MS = Date.parse('2026-11-11T12:00:00.000Z');

/** Epoch minute for a local wall-clock time. */
function minute(y: number, m: number, d: number, h: number, min: number): number {
  return Math.floor(new Date(y, m - 1, d, h, min).getTime() / 60000);
}

/** A still motion bucket at the given epoch minute. */
const bucket = (m: number): MotionBucket => ({ m, v: 0.1, s: 0 });

describe('lastNightBuckets', () => {
  it('keeps the sleep night and drops post-wake daytime motion', () => {
    const evening = minute(2026, 11, 16, 22, 0);
    const afterMidnight = minute(2026, 11, 17, 2, 0);
    const noon = minute(2026, 11, 17, 14, 0);
    const all = [bucket(noon), bucket(afterMidnight), bucket(evening)];

    // With the window, only the real night survives — a stray noon bucket must
    // never become the "last night" and blank the widget's DEEP / LIGHT bars.
    const night = lastNightBuckets(all, START, END);
    expect(night.map((x) => x.m)).toEqual([evening, afterMidnight]);
  });

  it('still splits by a plain gap when no window is given', () => {
    const all = [bucket(1000), bucket(1010), bucket(2000)];
    expect(lastNightBuckets(all).map((x) => x.m)).toEqual([2000]);
  });

  it('returns nothing when only stray daytime buckets exist (no fake night)', () => {
    // Regression: the old fall-through returned the noon buckets as the
    // "night", shipping 3 flat lines to the widget. With no night-length
    // group anywhere, the honest answer is empty — computeStageSegments
    // then anchors on the saved entry instead.
    const noon = minute(2026, 11, 17, 14, 0);
    const all = [bucket(noon), bucket(noon + 5)];
    expect(lastNightBuckets(all, START, END)).toEqual([]);
  });
});
import type { SleepEntry } from '../store';

function entry(start: string, end: string, id = 'e1'): SleepEntry {
  return {
    id,
    startTime: start,
    endTime: end,
    quality: null,
    mood: null,
    interruptions: 0,
    notes: '',
    source: 'manual',
  };
}

describe('latestSleepEntry', () => {
  it('picks the most recent night', () => {
    const now = new Date(NOW_MS);
    const entries = [
      entry('2026-11-08T14:00:00.000Z', '2026-11-09T06:00:00.000Z', 'old'),
      entry('2026-11-09T14:00:00.000Z', '2026-11-10T06:00:00.000Z', 'new'),
    ];
    expect(latestSleepEntry(entries, now)?.id).toBe('new');
  });

  it('returns null without entries', () => {
    expect(latestSleepEntry([], new Date())).toBeNull();
    expect(latestSleepEntry(undefined, new Date())).toBeNull();
  });
});

describe('computeSleepWidgetPayload', () => {
  it('is empty without sleep data', () => {
    const payload = computeSleepWidgetPayload([], new Date(NOW_MS));
    expect(payload.hasSleep).toBe(false);
    expect(payload.durationMin).toBe(0);
    expect(payload.interruptions).toBe(0);
    expect(payload.quality).toBe(0);
  });

  it('passes the realtime-weather extras through to the widget', () => {
    const payload = computeSleepWidgetPayload([], new Date(NOW_MS), {
      tempC: 31,
      weatherLat: 12.97,
      weatherLon: 77.59,
      weatherFetchedAt: 1730000000000,
    });
    expect(payload.tempC).toBe(31);
    expect(payload.weatherLat).toBe(12.97);
    expect(payload.weatherLon).toBe(77.59);
    expect(payload.weatherFetchedAt).toBe(1730000000000);
  });

  it('builds the duration and the two REM windows', () => {
    const now = new Date(NOW_MS);
    const entries = [entry('2026-11-10T16:00:00.000Z', '2026-11-11T00:20:00.000Z')];
    const payload = computeSleepWidgetPayload(entries, now);

    expect(payload.hasSleep).toBe(true);
    expect(payload.durationMin).toBe(8 * 60 + 20);
    expect(payload.bedTime).toBe(new Date(entries[0].startTime).getTime());
    expect(payload.wakeTime).toBe(new Date(entries[0].endTime).getTime());

    // Both REM windows sit inside the night, in order.
    expect(payload.rem1Start).toBeGreaterThanOrEqual(payload.bedTime);
    expect(payload.rem1End).toBeLessThanOrEqual(payload.wakeTime);
    expect(payload.rem2Start).toBeGreaterThan(payload.rem1End);
    expect(payload.rem2End).toBeLessThanOrEqual(payload.wakeTime);
    expect(payload.rem2Start).toBeGreaterThanOrEqual(payload.bedTime);
  });

  it('carries the wake-ups and the rating of the night', () => {
    const now = new Date(NOW_MS);
    const night = {
      ...entry('2026-11-10T16:00:00.000Z', '2026-11-11T00:20:00.000Z'),
      interruptions: 2,
      quality: 4,
    };
    const payload = computeSleepWidgetPayload([night], now);
    expect(payload.interruptions).toBe(2);
    expect(payload.quality).toBe(4);
  });

  it('never reports a rating outside 1–5', () => {
    const now = new Date(NOW_MS);
    const night = {
      ...entry('2026-11-10T16:00:00.000Z', '2026-11-11T00:20:00.000Z'),
      quality: 9,
    };
    const payload = computeSleepWidgetPayload([night], now);
    expect(payload.quality).toBe(5);
  });
});

describe('stage lanes (DEEP/LIGHT/AWAKE) — flat-line regressions', () => {
  /** A full recorded night: still minutes with one awake interruption. */
  function nightBuckets(bedMin: number, minutes = 420): MotionBucket[] {
    const out: MotionBucket[] = [];
    for (let i = 0; i < minutes; i++) {
      const m = bedMin + i;
      // One awake minute (sustained movement) halfway through.
      const awake = i === Math.floor(minutes / 2);
      out.push({ m, v: awake ? 2.5 : 0.1, s: awake ? 45 : 0 });
    }
    return out;
  }

  const bed = minute(2026, 11, 16, 22, 30); // 22:30 local
  const wake = bed + 420; // +7h → 05:30 local, inside the 21:30→09:30 window

  it('draws DEEP/LIGHT/AWAKE bars for a normal recorded night', () => {
    const segs = computeStageSegments(nightBuckets(bed), 'medium', START, END);
    const total = (l: number[][]) => l.reduce((s, [, len]) => s + len, 0);
    expect(total(segs.deep)).toBeGreaterThan(0.5);
    expect(total(segs.awake)).toBeGreaterThan(0);
    expect(total(segs.deep) + total(segs.light) + total(segs.awake)).toBeCloseTo(1, 1);
  });

  it('anchors on the saved entry when the window misses the night', () => {
    // Regression: the night was recorded under an older window (or the
    // window was changed since). The entry times/score showed, but the
    // window-based selection returned only a post-wake morning stray and
    // the lanes rendered as 3 flat lines.
    const saved = entry(
      new Date(bed * 60000).toISOString(),
      new Date(wake * 60000).toISOString(),
    );
    // Window that excludes the night entirely.
    const segs = computeStageSegments(nightBuckets(bed), 'medium', 8 * 60, 17 * 60, saved);
    const total = (l: number[][]) => l.reduce((s, [, len]) => s + len, 0);
    expect(total(segs.deep)).toBeGreaterThan(0.5);
    expect(total(segs.awake)).toBeGreaterThan(0);
    expect(total(segs.deep) + total(segs.light) + total(segs.awake)).toBeCloseTo(1, 1);
  });

  it('falls back to the segments stored on the entry when buckets are gone', () => {
    // The motion timeline expires after 36 h; a night saved with its stage
    // segments must keep drawing lanes forever from the entry alone.
    const saved = {
      ...entry(
        new Date(bed * 60000).toISOString(),
        new Date(wake * 60000).toISOString(),
      ),
      stageSegments: {
        deep: [[0, 0.4]],
        light: [[0.4, 0.5]],
        awake: [[0.9, 0.1]],
      },
    };
    const segs = computeStageSegments([], 'medium', START, END, saved);
    expect(segs).toEqual(saved.stageSegments);
  });

  it('never ships a lone post-wake group as the night', () => {
    // Buckets only AFTER the night (morning phone use): the gap-split tail
    // is 2 buckets 5 minutes apart — a stray, not a night. Without an
    // entry there is nothing honest to draw.
    const morning = [bucket(wake + 30), bucket(wake + 35)];
    expect(lastNightBuckets(morning, START, END)).toEqual([]);
    expect(computeStageSegments(morning, 'medium', START, END)).toEqual({
      deep: [],
      light: [],
      awake: [],
    });
  });

  it('payload stages come from the entry when the window misses', () => {
    const saved = entry(
      new Date(bed * 60000).toISOString(),
      new Date(wake * 60000).toISOString(),
    );
    const now = new Date(wake * 60000 + 3600000);
    const payload = computeSleepWidgetPayload([saved], now, {
      buckets: nightBuckets(bed),
      sleepStartMin: 8 * 60,
      sleepEndMin: 17 * 60,
    });
    expect(payload.hasSleep).toBe(true);
    const total = (l: number[][]) => l.reduce((s, [, len]) => s + len, 0);
    expect(total(payload.stages.deep)).toBeGreaterThan(0.5);
  });
});
