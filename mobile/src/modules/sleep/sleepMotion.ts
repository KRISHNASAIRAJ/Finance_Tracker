/**
 * sleepMotion — JS bridge to the native automatic sleep tracker (Android).
 *
 * The native side (SleepMotionService) runs a foreground service that samples
 * the accelerometer all night and stores one bucket per minute with the peak
 * movement. This module starts/stops that service and hands the timeline to
 * JS, where the sleep session is inferred.
 *
 * Degrades gracefully: on iOS / Expo Go (module missing) every call is a no-op
 * and `isSleepMotionAvailable()` returns false.
 */
import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * How readily movement counts as "awake".
 *  - low/medium/high: the usual bedtime ladder (high = even tiny movements wake).
 *  - travel: sleeping in a car / train / bus, where the vehicle itself keeps
 *    the phone moving all night — only strong, sustained movement (or the
 *    screen coming on, which always counts as awake) registers as waking.
 */
export type SleepSensitivity = 'low' | 'medium' | 'high' | 'travel';
export type SleepAlarmMode = 'smart' | 'fixed';

export interface SleepMotionConfig {
  /** Tracking on/off. */
  enabled: boolean;
  /** How small a movement counts as "awake" (higher = more sensitive). */
  sensitivity: SleepSensitivity;
  /** Night window start, minutes from local midnight. */
  sleepStartMin: number;
  /** Night window end, minutes from local midnight (may wrap midnight). */
  sleepEndMin: number;
  /** Smart alarm on/off. */
  alarmEnabled: boolean;
  /** smart = ring on the first movement inside the window, fixed = ring at wakeStart. */
  alarmMode: SleepAlarmMode;
  /** Alarm window start, minutes from local midnight. */
  wakeStartMin: number;
  /** Alarm window end, minutes from local midnight. */
  wakeEndMin: number;
  /** How long the alarm rings (minutes). */
  alarmDurationMin: number;
  /** Snooze length (minutes). */
  snoozeMin: number;
  /** Save a detected session into the sleep log without asking. */
  autoSave: boolean;
  /** Show the optional "you slept X" morning notification. Off by default. */
  morningBanner: boolean;
  /** Bedtime confirmed by "Going to bed" (epoch ms). 0 = none. */
  manualBedtimeMs: number;
}

export interface SleepMotionStatus {
  /** The tracker service is running. */
  running: boolean;
  /** When tracking started (epoch ms), 0 when never. */
  startedAt: number;
  /** Last sensor sample (epoch ms). */
  lastSampleAt: number;
  /** Last detected movement (epoch ms). */
  lastMovementAt: number;
  /** Start of the current stillness streak (epoch ms), 0 when moving. */
  stillSince: number;
  /** The alarm is ringing right now. */
  alarmActive: boolean;
  /** The settings the native side is using. */
  config: SleepMotionConfig;
}

/** One minute of motion: epoch minute + peak movement (m/s^2). */
export interface MotionBucket {
  m: number;
  v: number;
  /**
   * Seconds of *sustained* movement inside that minute. The native tracker
   * counts them (5 s per sample above the threshold) — this is what makes
   * the tracker usable with the phone under a pillow. `undefined` = an old
   * bucket recorded before the counter existed.
   */
  s?: number;
  /**
   * Seconds the screen was interactive inside that minute — a minute with the
   * screen on is definitely awake, whatever the accelerometer said. `undefined`
   * = an old bucket recorded before the counter existed.
   */
  o?: number;
}

export const DEFAULT_SLEEP_MOTION_CONFIG: SleepMotionConfig = {
  // On by default: the tracker starts itself when the night window opens
  // (native exact alarm) — no nightly tap needed. The dashboard toggle can
  // still turn it off; that choice is then respected (see the one-time
  // autostart migration in ensureAutoTrackingArmed).
  enabled: true,
  sensitivity: 'medium',
  sleepStartMin: 21 * 60 + 30, // 21:30
  sleepEndMin: 9 * 60 + 30, // 09:30 (next day)
  alarmEnabled: false,
  alarmMode: 'smart',
  wakeStartMin: 6 * 60 + 30, // 06:30
  wakeEndMin: 7 * 60, // 07:00
  alarmDurationMin: 2,
  snoozeMin: 9,
  autoSave: true,
  morningBanner: false,
  manualBedtimeMs: 0,
};

const SleepMotionModule = NativeModules.SleepMotion as
  | {
      isAvailable: () => Promise<boolean>;
      start: (config: SleepMotionConfig) => Promise<boolean>;
      startAt: (bedtimeMs: number, config: SleepMotionConfig) => Promise<boolean>;
      endManualNight: () => Promise<boolean>;
      stop: () => Promise<boolean>;
      setConfig: (config: SleepMotionConfig) => Promise<boolean>;
      getStatus: () => Promise<SleepMotionStatus>;
      getBuckets: () => Promise<MotionBucket[]>;
      clearBuckets: () => Promise<boolean>;
      stopAlarm: () => Promise<boolean>;
    }
  | undefined;

/** True when the native tracker exists (Android with the native module). */
export function isSleepMotionAvailable(): boolean {
  return Platform.OS === 'android' && !!SleepMotionModule;
}

/** The minute of the local day (0 … 1439). */
export function minutesOfDay(now: Date = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

/**
 * Is this minute of the day inside the night window?
 *
 * The tracker is a NIGHT service: outside the window it does not run at all
 * (no "Sleep tracking" notification during the day).
 */
export function isInNightWindow(
  config: Pick<SleepMotionConfig, 'sleepStartMin' | 'sleepEndMin'>,
  minuteOfDay: number
): boolean {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  const s = ((config.sleepStartMin % 1440) + 1440) % 1440;
  const e = ((config.sleepEndMin % 1440) + 1440) % 1440;
  // A zero-length window means "always".
  if (s === e) return true;
  return s < e ? m >= s && m <= e : m >= s || m <= e;
}

/** May the tracker run right now? */
export function isTrackingTime(
  config: Pick<SleepMotionConfig, 'sleepStartMin' | 'sleepEndMin'>,
  now: Date = new Date()
): boolean {
  return isInNightWindow(config, minutesOfDay(now));
}

/** The next time the night window opens. */
export function nextWindowStart(
  config: Pick<SleepMotionConfig, 'sleepStartMin'>,
  now: Date = new Date()
): Date {
  const next = new Date(now.getTime());
  next.setHours(Math.floor(config.sleepStartMin / 60), config.sleepStartMin % 60, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next;
}

/** Fill in any missing fields so the native side never gets undefined. */
export function withDefaults(config?: Partial<SleepMotionConfig> | null): SleepMotionConfig {
  return { ...DEFAULT_SLEEP_MOTION_CONFIG, ...(config || {}) };
}

/**
 * Wake-window length in minutes (wakeEnd − wakeStart, wrapping midnight).
 * Pure — drives the smart-alarm preset/custom length chips.
 */
export function wakeWindowLengthMin(wakeStartMin: number, wakeEndMin: number): number {
  return (((wakeEndMin - wakeStartMin) % 1440) + 1440) % 1440;
}

/**
 * Wake-window start for a chosen length ending at `wakeEndMin` (the target
 * wake time). Length clamped to 1–240 minutes. Pure.
 */
export function wakeWindowStartForLength(wakeEndMin: number, lengthMin: number): number {
  const len = Math.min(240, Math.max(1, Math.round(lengthMin || 0)));
  return (((wakeEndMin - len) % 1440) + 1440) % 1440;
}

/** Start (or re-arm) the tracker. */
export async function startMotionTracking(
  config?: Partial<SleepMotionConfig> | null
): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.start(withDefaults(config));
    return true;
  } catch {
    return false;
  }
}

const AUTOSTART_FLAG_KEY = 'meridian-sleep-autostart-v1';

/**
 * Arm automatic tracking on app open/foreground — no nightly tap required.
 *
 * One-time migration: installs that predate the on-by-default tracker have
 * `enabled: false` persisted. On the first run after this ships, switch it
 * on (once) so tracking starts by itself at the night window even if the
 * user never opens Sleep settings. After that one-time flip the dashboard
 * toggle is respected exactly: off means the native alarm stays cancelled.
 *
 * Every call also re-arms/starts when enabled and not running (native
 * `start` arms the window-open alarm during the day and starts the service
 * inside the window), healing a dead service or a lost alarm.
 */
export async function ensureAutoTrackingArmed(
  config: SleepMotionConfig,
  applyPatch: (patch: Partial<SleepMotionConfig>) => void
): Promise<void> {
  if (!isSleepMotionAvailable()) return;
  try {
    const flagged = await AsyncStorage.getItem(AUTOSTART_FLAG_KEY).catch(() => '1');
    let effective = config;
    if (!flagged) {
      await AsyncStorage.setItem(AUTOSTART_FLAG_KEY, '1').catch(() => {});
      if (!config.enabled) {
        const patched = { ...config, enabled: true };
        applyPatch({ enabled: true });
        effective = patched;
      }
    }
    if (!effective.enabled) return;
    const status = await getMotionStatus().catch(() => null);
    if (!status?.running) {
      await startMotionTracking(effective);
    }
  } catch (e) {
    __DEV__ && console.warn('[sleepMotion] ensureAutoTrackingArmed suppressed', e);
  }
}

/**
 * "Going to bed" was tapped: start tracking from that exact moment, even when
 * it is earlier than the configured night window (e.g. 20:00 vs a 21:30 window).
 * The bedtime is passed to native and used as the session's start by inference.
 */
export async function startMotionTrackingAt(
  bedtimeMs: number,
  config?: Partial<SleepMotionConfig> | null
): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.startAt(bedtimeMs, withDefaults(config));
    return true;
  } catch {
    return false;
  }
}

/** "Good morning" / cancelled bedtime: end the manual night. */
export async function endManualSleepNight(): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.endManualNight();
    return true;
  } catch {
    return false;
  }
}

/** Stop the tracker (settings are kept). */
export async function stopMotionTracking(): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.stop();
    return true;
  } catch {
    return false;
  }
}

/** Push new settings to the native tracker. */
export async function setMotionConfig(
  config?: Partial<SleepMotionConfig> | null
): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.setConfig(withDefaults(config));
    return true;
  } catch {
    return false;
  }
}

/** Current tracker status (null when unavailable). */
export async function getMotionStatus(): Promise<SleepMotionStatus | null> {
  if (!SleepMotionModule) return null;
  try {
    const raw = await SleepMotionModule.getStatus();
    if (!raw) return null;
    return {
      running: !!raw.running,
      startedAt: Number(raw.startedAt) || 0,
      lastSampleAt: Number(raw.lastSampleAt) || 0,
      lastMovementAt: Number(raw.lastMovementAt) || 0,
      stillSince: Number(raw.stillSince) || 0,
      alarmActive: !!raw.alarmActive,
      config: withDefaults(raw.config),
    };
  } catch {
    return null;
  }
}

/** The recorded motion timeline (one bucket per minute). */
export async function getMotionBuckets(): Promise<MotionBucket[]> {
  if (!SleepMotionModule) return [];
  try {
    const raw = await SleepMotionModule.getBuckets();
    if (!Array.isArray(raw)) return [];
    return raw
      .map((b) => ({
        m: Number(b?.m) || 0,
        v: Number(b?.v) || 0,
        s:
          typeof b?.s === 'number' && Number.isFinite(b.s) && b.s >= 0
            ? b.s
            : undefined,
        o:
          typeof b?.o === 'number' && Number.isFinite(b.o) && b.o >= 0
            ? b.o
            : undefined,
      }))
      .filter((b) => b.m > 0);
  } catch {
    return [];
  }
}

/** Wipe the recorded timeline. */
export async function clearMotionBuckets(): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.clearBuckets();
    return true;
  } catch {
    return false;
  }
}

/** Silence a ringing alarm. */
export async function stopMotionAlarm(): Promise<boolean> {
  if (!SleepMotionModule) return false;
  try {
    await SleepMotionModule.stopAlarm();
    return true;
  } catch {
    return false;
  }
}
