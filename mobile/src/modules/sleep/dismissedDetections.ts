/**
 * dismissedDetections — "the user tapped Dismiss on this detected session".
 *
 * The Sleep dashboard re-infers the session from the motion timeline every
 * time it mounts (and every 30 s while open), so a purely in-memory dismiss
 * (`setAutoSession(null)`) reappeared on the very next refresh. We persist
 * the dismissed bed→wake range here instead: the dashboard hides that
 * detection, and the background auto-save leaves it alone too. A deliberate
 * manual Save still works — it un-dismisses the range first.
 *
 * Matching is by range overlap, not exact timestamps, so a re-inference that
 * shifts bed/wake by a few minutes (more buckets, a sensitivity change)
 * still counts as the same dismissed detection.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'meridian-sleep-dismissed-detections';
/** Cap the list so it never grows unbounded (oldest first out). */
const MAX_RANGES = 90;

interface DismissedRange {
  bed: number;
  wake: number;
}

function overlaps(aBed: number, aWake: number, bBed: number, bWake: number): boolean {
  return aBed < bWake && bBed < aWake;
}

/** Dev-only diagnostic for a swallowed storage failure (never blocks the UI). */
function logSuppressed(e: unknown): void {
  __DEV__ && console.warn('[dismissedDetections] suppressed error', e);
}

async function readRanges(): Promise<DismissedRange[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is DismissedRange =>
        !!r && Number.isFinite(r.bed) && Number.isFinite(r.wake) && r.wake > r.bed,
    );
  } catch (e) {
    logSuppressed(e);
    return [];
  }
}

/** Remember that the user dismissed this detected session. */
export async function dismissDetection(bedTime: number, wakeTime: number): Promise<void> {
  if (!(wakeTime > bedTime)) return;
  try {
    const ranges = await readRanges();
    if (ranges.some((r) => overlaps(r.bed, r.wake, bedTime, wakeTime))) return;
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify([...ranges, { bed: bedTime, wake: wakeTime }].slice(-MAX_RANGES)),
    );
  } catch (e) {
    /* best-effort — the in-memory hide still applies for this screen visit */
    logSuppressed(e);
  }
}

/** True when the user dismissed a detection covering this bed→wake range. */
export async function isDetectionDismissed(bedTime: number, wakeTime: number): Promise<boolean> {
  if (!(wakeTime > bedTime)) return false;
  const ranges = await readRanges();
  return ranges.some((r) => overlaps(r.bed, r.wake, bedTime, wakeTime));
}

/** Forget a dismissal (a deliberate manual Save changed the user's mind). */
export async function undismissDetection(bedTime: number, wakeTime: number): Promise<void> {
  try {
    const ranges = await readRanges();
    const kept = ranges.filter((r) => !overlaps(r.bed, r.wake, bedTime, wakeTime));
    if (kept.length === ranges.length) return;
    await AsyncStorage.setItem(KEY, JSON.stringify(kept));
  } catch (e) {
    logSuppressed(e);
  }
}
