/**
 * Unit tests for dismissedDetections ("the user tapped Dismiss on this
 * detected session — never show or auto-save it again").
 */

// A stateful AsyncStorage mock so writes are visible to reads.
let mockBacking: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockBacking[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockBacking[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete mockBacking[k]; }),
  },
}));

import {
  dismissDetection,
  isDetectionDismissed,
  undismissDetection,
} from '../dismissedDetections';

const MINUTE = 60000;
const BASE = new Date(2026, 10, 14, 22, 0, 0, 0).getTime();

describe('dismissedDetections', () => {
  beforeEach(() => {
    mockBacking = {};
    jest.clearAllMocks();
  });

  it('round-trips a dismissed detection', async () => {
    const bed = BASE;
    const wake = BASE + 120 * MINUTE;
    expect(await isDetectionDismissed(bed, wake)).toBe(false);
    await dismissDetection(bed, wake);
    expect(await isDetectionDismissed(bed, wake)).toBe(true);
  });

  it('matches a re-inference whose times shifted by a few minutes', async () => {
    await dismissDetection(BASE, BASE + 120 * MINUTE);
    // Same night, re-inferred 5 minutes later at both ends.
    expect(await isDetectionDismissed(BASE + 5 * MINUTE, BASE + 125 * MINUTE)).toBe(true);
  });

  it('does not match a different night', async () => {
    await dismissDetection(BASE, BASE + 120 * MINUTE);
    const nextNight = BASE + 24 * 60 * MINUTE;
    expect(await isDetectionDismissed(nextNight, nextNight + 120 * MINUTE)).toBe(false);
  });

  it('undismiss forgets the range (manual Save changed the mind)', async () => {
    const bed = BASE;
    const wake = BASE + 120 * MINUTE;
    await dismissDetection(bed, wake);
    await undismissDetection(bed, wake);
    expect(await isDetectionDismissed(bed, wake)).toBe(false);
  });

  it('ignores invalid ranges and caps the stored list', async () => {
    await dismissDetection(BASE + 120 * MINUTE, BASE); // wake before bed
    expect(await isDetectionDismissed(BASE, BASE + 120 * MINUTE)).toBe(false);

    for (let i = 0; i < 100; i += 1) {
      const bed = BASE + i * 24 * 60 * MINUTE;
      // eslint-disable-next-line no-await-in-loop
      await dismissDetection(bed, bed + 60 * MINUTE);
    }
    const raw = mockBacking['meridian-sleep-dismissed-detections'];
    expect(JSON.parse(raw).length).toBeLessThanOrEqual(90);
  });
});
