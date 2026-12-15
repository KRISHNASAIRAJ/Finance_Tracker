/**
 * sleepLiveSync — an hourly cloud backup of the in-progress sleep night.
 *
 * The native motion service records the night on the device; until now the
 * timeline only landed in the cloud when the user next opened the app and ran
 * autoSave. This task pushes a *live* snapshot row into `sleep_logs` every
 * hour (a stable row per night, id `live_<yyyy-mm-dd>`) so the cloud — and the
 * web — always sees the running night. In the morning, autoSave promotes the
 * same row to the final record (same id, no duplicates).
 *
 * Cadence honesty: the OS decides the real floor for background fetch —
 * `minimumInterval` is a floor, not a guarantee. The snapshot is ALSO pushed
 * on every app open/foreground, so it is as fresh as the device can make it.
 */
import { processSyncQueue } from './syncQueue';
import { peekPending } from './pendingRegistry';
import { useSleepStore } from '../modules/sleep/store';
import {
  DEFAULT_SLEEP_MOTION_CONFIG,
  ensureAutoTrackingArmed,
  getMotionBuckets,
  isSleepMotionAvailable,
} from '../modules/sleep/sleepMotion';
import {
  inferSleepSession,
  motionThreshold,
  movingSecondsThreshold,
} from '../modules/sleep/sleepInference';
import { isSameNight } from '../modules/sleep/sleepNights';
import { isSleepNightRangeDeleted } from '../modules/sleep/deletedNights';
import { maybePostSleepSummary } from '../modules/sleep/sleepSummaryNotify';
import { pushMotionNights } from './sleepMotionCloudSync';
import { localDayKey } from '../modules/finance/financeFormat';
import { supabase } from './supabaseClient';

function warnSuppressed(e: unknown): void {
  if (__DEV__) console.warn('[sleepLiveSync] suppressed error', e);
}

const LIVE_TASK = 'meridian-sleep-live-sync';
const LIVE_ID = (dayKey: string) => `live_${dayKey}`;
/** Fewer buckets than this and the night is not worth backing up. */
const MIN_BUCKETS = 20;
const LIVE_NOTES = 'Auto-detected (live)';

let TaskManager: any = null;
let BackgroundFetch: any = null;

function ensureTasks(): boolean {
  if (TaskManager && BackgroundFetch) return true;
  try {
    // Dynamic requires — optional native modules unavailable in Expo Go
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    TaskManager = require('expo-task-manager');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    BackgroundFetch = require('expo-background-fetch');
    return true;
  } catch {
    return false;
  }
}

export interface LiveNight {
  startMs: number;
  endMs: number;
  interruptions: number;
  wakeUps: Array<{ startMs: number; endMs: number; minutes: number }>;
}

/** The in-progress (or just-ended) night from the motion timeline. */
export async function collectLiveNight(now: number = Date.now()): Promise<LiveNight | null> {
  if (!isSleepMotionAvailable()) return null;
  const cfg = useSleepStore.getState().autoConfig ?? DEFAULT_SLEEP_MOTION_CONFIG;
  if (!cfg.enabled) return null;
  try {
    const buckets = await getMotionBuckets();
    if (!buckets || buckets.length === 0) return null;
    const cutoff = now - 18 * 3600 * 1000;
    const recent = buckets.filter((b) => b.m * 60000 >= cutoff);
    if (recent.length < MIN_BUCKETS) return null;
    const inferred = inferSleepSession(recent, {
      threshold: motionThreshold(cfg.sensitivity),
      movingSeconds: movingSecondsThreshold(cfg.sensitivity),
      sleepStartMin: cfg.sleepStartMin,
      sleepEndMin: cfg.sleepEndMin,
      minSessionMin: 30, // partial nights are worth backing up
      sensitivity: cfg.sensitivity,
      wakeStartMin: cfg.wakeStartMin,
      wakeEndMin: cfg.wakeEndMin,
      // Honour an explicit "Going to bed" time so the live row starts where the
      // user actually went to bed, not at the first motion sample in the window.
      manualBedtimeMs: cfg.manualBedtimeMs,
    });
    const lastBucketEnd = (recent[recent.length - 1].m + 1) * 60000;
    const startMs = inferred?.bedTime ?? recent[0].m * 60000;
    const endMs = inferred?.wakeTime ?? lastBucketEnd;
    if (endMs - startMs < 30 * 60 * 1000) return null;
    return {
      startMs,
      endMs,
      interruptions: inferred?.interruptions ?? 0,
      wakeUps: inferred?.wakeUps ?? [],
    };
  } catch {
    return null;
  }
}

export type LiveSyncResult = 'pushed' | 'none' | 'unauthenticated' | 'error';

/** Push (or refresh) the live row for tonight, and prune stale ones. */
export async function pushLiveNight(now: number = Date.now()): Promise<LiveSyncResult> {
  try {
    // Flush anything the user did on this device first — ordering matters
    // for the "final record supersedes live row" cleanup below.
    await processSyncQueue().catch(() => {});
    // Post the finished night's summary once. This is the hourly background
    // task, so it works even when the app is closed; the per-night marker makes
    // it safe to call every hour.
    maybePostSleepSummary(now).catch(() => {});
    // Upload the raw buckets alongside the night summary so the scoring can be
    // validated/tuned from the cloud without needing the physical device.
    pushMotionNights().catch(() => {});
    const night = await collectLiveNight(now);
    if (!night) return 'none';
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 'unauthenticated';
    const dayKey = localDayKey(new Date(night.startMs));
    const id = LIVE_ID(dayKey);
    // The user deleted this night — keep the cloud live row gone for good.
    // Nights can straddle midnight; check both local days.
    if (await isSleepNightRangeDeleted(night.startMs, night.endMs)) {
      const wakeDay = localDayKey(new Date(night.endMs));
      const ids = wakeDay !== dayKey ? [id, LIVE_ID(wakeDay)] : [id];
      try {
        await supabase.from('sleep_logs').delete().in('id', ids).eq('user_id', user.id);
      } catch (e) {
        /* best-effort */
        warnSuppressed(e);
      }
      return 'none';
    }
    // A queued user edit to this live row (e.g. corrected times) wins
    // over the inference snapshot — this direct upsert bypasses the
    // queue, so without the guard it clobbered those edits in the cloud
    // every hour. The flush above usually lands the edit first; if it
    // is still pending (offline/failed), skip this backup round.
    if (peekPending().has(`sleep_logs|${id}`)) return 'none';
    const { error } = await supabase.from('sleep_logs').upsert(
      {
        id,
        user_id: user.id,
        start_time: new Date(night.startMs).toISOString(),
        end_time: new Date(night.endMs).toISOString(),
        interruptions: night.interruptions,
        wake_ups: night.wakeUps,
        notes: LIVE_NOTES,
        source: 'auto-motion',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
    if (error) return 'error';

    // Prune old live rows whose night already has a final (non-live) entry.
    try {
      const { data: stale } = await supabase
        .from('sleep_logs')
        .select('id, start_time, end_time')
        .eq('user_id', user.id)
        .like('id', 'live_%')
        .lt('end_time', new Date(now - 36 * 3600 * 1000).toISOString());
      const entries = useSleepStore.getState().entries as Array<{
        startTime: string;
        endTime: string;
        notes?: string;
      }>;
      for (const row of stale ?? []) {
        const range = {
          startTime: row.start_time as string,
          endTime: row.end_time as string,
        };
        const hasFinal = entries.some(
          (e) => !String(e.notes ?? '').startsWith(LIVE_NOTES) && isSameNight(e, range),
        );
        if (hasFinal) {
          await supabase.from('sleep_logs').delete().eq('id', row.id as string).eq('user_id', user.id);
        }
      }
    } catch (e) {
      /* best-effort cleanup */
      warnSuppressed(e);
    }
    return 'pushed';
  } catch {
    return 'error';
  }
}

function defineTask(): boolean {
  if (!ensureTasks()) return false;
  try {
    TaskManager.defineTask(LIVE_TASK, async () => {
      const result = await pushLiveNight();
      return result === 'pushed'
        ? BackgroundFetch.BackgroundFetchResult.NewData
        : BackgroundFetch.BackgroundFetchResult.NoData;
    });
    return true;
  } catch {
    return false;
  }
}

/** Register the hourly live-sync task (idempotent). */
export async function registerSleepLiveSync(): Promise<boolean> {
  if (!defineTask()) return false;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(LIVE_TASK);
    if (registered) return true;
    await BackgroundFetch.registerTaskAsync(LIVE_TASK, {
      minimumInterval: 3600, // hourly floor — the OS may stretch it
      stopOnTerminate: false,
      startOnBoot: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** Fire-and-forget push — called on every app open/foreground. */
export function triggerSleepLiveSync(): void {
  // Arm automatic tracking (one-time on-by-default migration + heal a dead
  // service / lost window alarm) — tracking must start at the night window
  // even if the user never opens Sleep settings that day.
  try {
    const sleepState = useSleepStore.getState();
    ensureAutoTrackingArmed(sleepState.autoConfig, (patch) =>
      useSleepStore.getState().setAutoConfig(patch)
    ).catch(() => {});
  } catch (e) {
    warnSuppressed(e);
  }
  pushLiveNight().catch(() => {});
  // Foreground catch-up in case the hourly task was throttled / missed.
  maybePostSleepSummary().catch(() => {});
  pushMotionNights().catch(() => {});
  // Refresh the Clock + Sleep widget's DEEP / LIGHT bars from the current
  // timeline. This does not depend on weather succeeding.
  try {
    const { pushSleepWidget } = require('./sleepWidget');
    pushSleepWidget().catch(() => {});
  } catch (e) {
    /* best-effort */
    warnSuppressed(e);
  }
}
