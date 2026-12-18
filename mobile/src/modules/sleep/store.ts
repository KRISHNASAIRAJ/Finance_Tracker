/**
 * SleepStore — Zustand store for sleep logs with offline sync queue support.
 * Mirrors the weightStore pattern: local-first writes + sync queue enqueue.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SLEEP_MOTION_CONFIG, type SleepMotionConfig } from './sleepMotion';
import {
  DEFAULT_CLOCK_ALARM,
  type ClockAlarmGroup,
  type ClockAlarmGroupKey,
  type ClockAlarmState,
} from './clockAlarm';
import type { WakeUp } from './sleepInference';
import { dedupeEntries, findSameNight, isSameNight } from './sleepNights';
import { tombstoneDeletedNightRange } from './deletedNights';
import { applySleepHabitTicks } from './sleepHabitAutomation';

export interface SleepEntry {
  id: string;
  /** ISO timestamps (UTC in DB, but stored locally as full ISO strings) */
  startTime: string;
  endTime: string;
  /** 1–5 quality rating */
  quality: number | null;
  /** morning mood label */
  mood: string | null;
  /** night wake-ups */
  interruptions: number;
  /** Every wake-up with its exact time and length (the "remember it" data). */
  wakeUps?: WakeUp[];
  /** Short blips absorbed into sleep by the scoring rescoring. */
  microArousals?: number;
  /** Minutes scored as sleep (excludes unknown/no-data minutes). */
  sleepMinutes?: number;
  /** Minutes with no bucket — never counted as sleep. */
  unknownMinutes?: number;
  /** Scoring cutoff used — logged so it can be tuned against real nights. */
  cutoffUsed?: number;
  /**
   * DEEP/LIGHT/AWAKE lane segments ([start, length] fractions, per lane) as
   * computed when this night was detected. Persisted on the entry so the
   * home-screen widgets keep showing the lanes after the motion timeline's
   * 36-hour retention expires. Local-only (no DB column) — the cloud merge
   * preserves it.
   */
  stageSegments?: { deep: number[][]; light: number[][]; awake: number[][] };
  /**
   * Set when the wake was decided by a phone-use gap but stillness followed
   * (see InferredSleep.ambiguousWake). Drives the one-time morning question.
   */
  ambiguousWake?: { gapStartIso: string; gapMinutes: number; stillEndIso: string };
  /** The morning question for this night was answered — never ask again. */
  wakePromptAnswered?: boolean;
  notes: string;
  /** 'manual' | 'auto' | 'auto-motion' */
  source: string;
}

/** A session detected by the motion tracker, offered to the user. */
export interface DetectedSleepSession {
  bedTime: number;
  wakeTime: number;
  interruptions: number;
  durationMin: number;
  wakeUps: WakeUp[];
  microArousals?: number;
  sleepMinutes?: number;
  unknownMinutes?: number;
  cutoffUsed?: number;
}

interface SleepState {
  entries: SleepEntry[];
  /** bedtime reminder hour/min (IST) — user-configurable, null = off */
  reminderTime: { hour: number; minute: number } | null;
  /** Settings of the automatic (accelerometer) sleep tracker. */
  autoConfig: SleepMotionConfig;
  /** Latest session detected by the motion tracker (not saved yet). */
  autoSession: DetectedSleepSession | null;
  /** The two repeating clock alarms (Mon-Wed / rest) - device-local. */
  clockAlarm: ClockAlarmState;
  addEntry: (entry: Omit<SleepEntry, 'id'>, userId?: string) => string;
  editEntry: (id: string, data: Partial<SleepEntry>, userId?: string) => void;
  deleteEntry: (id: string, userId?: string) => void;
  setReminderTime: (time: { hour: number; minute: number } | null) => void;
  setAutoConfig: (patch: Partial<SleepMotionConfig>) => void;
  setAutoSession: (session: DetectedSleepSession | null) => void;
  setClockAlarmGroup: (key: ClockAlarmGroupKey, patch: Partial<ClockAlarmGroup>) => void;
  markClockAlarmsSynced: (key: string | null) => void;
}

function flush() {
  const t = setTimeout(() => {
    try {
      const { processSyncQueue } = require('../../services/syncQueue');
      processSyncQueue().catch((_e: Error) => {});
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
  }, 300);
  // Don't keep the JS env alive just for a sync attempt
  if (typeof t === 'object' && t && typeof (t as any).unref === 'function') {
    (t as any).unref();
  }
}

async function enq(entity: string, action: string, data: Record<string, unknown>) {
  try {
    const { enqueue } = require('../../services/syncQueue');
    await enqueue(entity, action as 'create' | 'update' | 'delete', data);
    flush();
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
}

/**
 * Push sleep settings (reminder + auto-tracker config) to user_settings
 * as one JSON blob — same pattern as habit_defs / career_goals_json /
 * service_reminder_json. Was local-only by construction: edits on this
 * device never reached the cloud (or the web app).
 */
function syncSleepSettings() {
  try {
    const s = useSleepStore.getState();
    enq('user_settings', 'create', {
      sleep_settings_json: JSON.stringify({
        reminderTime: s.reminderTime,
        autoConfig: s.autoConfig,
      }),
    });
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
}

/** Refresh the home-screen Clock + Sleep widget (best-effort). */
function refreshWidget() {
  try {
    const { pushSleepWidget } = require('../../services/sleepWidget');
    pushSleepWidget().catch(() => {});
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[store] suppressed error', _e); }
}

export function sleepDurationHours(entry: Pick<SleepEntry, 'startTime' | 'endTime'>): number {
  const ms = new Date(entry.endTime).getTime() - new Date(entry.startTime).getTime();
  return Math.max(0, ms / 3600000);
}

/** Format hours as "7h 32m" */
export function formatSleepDuration(hours: number): string {
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export const useSleepStore = create<SleepState>()(
  persist(
    (set, get) => ({
      entries: [],
      reminderTime: null,
      autoConfig: { ...DEFAULT_SLEEP_MOTION_CONFIG },
      autoSession: null,
      clockAlarm: { ...DEFAULT_CLOCK_ALARM },
      addEntry: (entry, userId) => {
        // Idempotency guard: one NIGHT = one record. The widget deep link, the
        // dashboard's SharedPreferences fallback and the motion tracker can all
        // log the same night — keep the first, skip the rest.
        const dup = findSameNight(get().entries, entry);
        if (dup) {
          // The existing record wins, but the device-local lane segments must
          // never be lost: the widget draws from them after the 36 h motion
          // timeline is gone. A manual log or a cloud row usually has none, so
          // the tracker's segments are carried onto it here.
          if (entry.stageSegments && !dup.stageSegments) {
            set((s) => ({
              entries: s.entries.map((e) =>
                e.id === dup.id ? { ...e, stageSegments: entry.stageSegments } : e
              ),
            }));
            refreshWidget();
          }
          return dup.id;
        }

        const id = Math.random().toString(36).substring(2, 9);
        const full: SleepEntry = {
          id,
          startTime: entry.startTime,
          endTime: entry.endTime,
          quality: entry.quality ?? null,
          mood: entry.mood ?? null,
          interruptions: entry.interruptions ?? 0,
          wakeUps: entry.wakeUps ?? [],
          microArousals: entry.microArousals,
          sleepMinutes: entry.sleepMinutes,
          unknownMinutes: entry.unknownMinutes,
          cutoffUsed: entry.cutoffUsed,
          stageSegments: entry.stageSegments,
          ambiguousWake: entry.ambiguousWake,
          wakePromptAnswered: entry.wakePromptAnswered,
          notes: entry.notes || '',
          source: entry.source || 'manual',
        };
        set((s) => {
          const updated = [...s.entries, full];
          updated.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
          return { entries: updated };
        });
        enq('sleep_logs', 'create', {
          id,
          user_id: userId || null,
          start_time: full.startTime,
          end_time: full.endTime,
          quality: full.quality,
          mood: full.mood,
          interruptions: full.interruptions,
          wake_ups: full.wakeUps ?? [],
          notes: full.notes,
          source: full.source,
          updated_at: new Date().toISOString(),
        });
        refreshWidget();
        // A logged night earns the sleep habits (6h+ / bed by 11) for its
        // wake-up day; manual untick afterwards always wins.
        applySleepHabitTicks(full, userId);
        return id;
      },

      editEntry: (id, data, userId) => {
        const current = get().entries.find((e) => e.id === id);
        if (!current) return;
        const merged = { ...current, ...data };
        set((s) => {
          const updated = s.entries.map((e) => (e.id === id ? merged : e));
          updated.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
          return { entries: updated };
        });
        enq('sleep_logs', 'create', {
          id,
          user_id: userId || null,
          start_time: merged.startTime,
          end_time: merged.endTime,
          quality: merged.quality,
          mood: merged.mood,
          interruptions: merged.interruptions,
          wake_ups: merged.wakeUps ?? [],
          notes: merged.notes,
          source: merged.source,
          updated_at: new Date().toISOString(),
        });
        // The rating / times of a night also live on the home-screen widget.
        refreshWidget();
        // Edited times may now earn (or no longer earn) the sleep habits;
        // applySleepHabitTicks only ever adds, never removes.
        applySleepHabitTicks(merged, userId);
      },

      deleteEntry: (id, userId) => {
        const target = get().entries.find((e) => e.id === id);
        set((s) => ({ entries: s.entries.filter((e) => e.id !== id) }));
        // Never resurrect the night: the auto-save, the hourly live backup and
        // the cloud pull all check this tombstone before re-creating it.
        // Nights can straddle midnight — tombstone both local days in ONE
        // write (two independent writes race and one clobbers the other).
        if (target?.startTime) {
          tombstoneDeletedNightRange(target.startTime, target.endTime).catch(() => {});
        }
        enq('sleep_logs', 'delete', { id, user_id: userId || null });
        // Best-effort: drop the cloud row right now (by id) so a relaunch
        // before the queue flushes cannot resurrect it. The queued delete
        // above stays as the offline path; this is exactly the row the
        // user deleted, nothing else.
        try {
          const { supabase } = require('../../services/supabaseClient');
          supabase
            .from('sleep_logs')
            .delete()
            .eq('id', id)
            .then(() => {})
            .catch(() => {});
        } catch (_e) { /* offline — the queue handles it */  __DEV__ && console.warn('[store] suppressed error', _e); }
        refreshWidget();
      },

      setReminderTime: (time) => {
        set({ reminderTime: time });
        syncSleepSettings();
      },

      setAutoConfig: (patch) => {
        set((s) => ({ autoConfig: { ...s.autoConfig, ...patch } }));
        syncSleepSettings();
      },

      setAutoSession: (session) => {
        set({ autoSession: session });
      },

      setClockAlarmGroup: (key, patch) => {
        set((s) => ({
          clockAlarm: {
            ...s.clockAlarm,
            [key]: { ...s.clockAlarm[key], ...patch },
            // The Clock app still holds the previous schedule until the new
            // one is sent - bring the "Set in Clock" action back.
            lastSyncedKey: null,
          },
        }));
      },

      markClockAlarmsSynced: (key) => {
        set((s) => ({ clockAlarm: { ...s.clockAlarm, lastSyncedKey: key } }));
      },
    }),
    {
      name: 'meridian-sleep-storage',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      // The night window moved from 21:00–12:00 to 21:30–09:30. An install
      // that still carries the OLD default gets the new one — a window the
      // user never touched themselves.
      migrate: (persisted: any) => {
        const state = { ...(persisted ?? {}) };
        const cfg = state.autoConfig;
        if (
          cfg &&
          cfg.sleepStartMin === 21 * 60 &&
          cfg.sleepEndMin === 12 * 60
        ) {
          state.autoConfig = {
            ...cfg,
            sleepStartMin: DEFAULT_SLEEP_MOTION_CONFIG.sleepStartMin,
            sleepEndMin: DEFAULT_SLEEP_MOTION_CONFIG.sleepEndMin,
          };
        }
        // The clock alarm arrived after v2 - fill its groups on old installs.
        const alarm = state.clockAlarm;
        state.clockAlarm = {
          ...DEFAULT_CLOCK_ALARM,
          ...(alarm ?? {}),
          monTueWed: { ...DEFAULT_CLOCK_ALARM.monTueWed, ...(alarm?.monTueWed ?? {}) },
          rest: { ...DEFAULT_CLOCK_ALARM.rest, ...(alarm?.rest ?? {}) },
        };
        return state;
      },
      // Older installs can carry several records for the same night (the
      // tracker and a manual log). One night = one record → drop the extras
      // when the store hydrates.
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        // Push the just-hydrated night to the home-screen widgets.
        // Entry mutations push on change, but hydration pushed nothing —
        // and an early cold-start push (before hydration) cached a blank
        // hasSleep=false payload that nothing overwrote. Deferred like
        // the dedupe below: the store is still being created here.
        setTimeout(() => {
          refreshWidget();
        }, 0);
        const entries = state.entries ?? [];
        if (entries.length < 2) return;
        const sorted = [...entries].sort(
          (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        );
        // The record kept by the dedupe is the EARLIEST one of a night, and it
        // can be the one without the device-local lane segments (a manual log
        // next to the tracker's record). Carry them over before dropping the
        // extras so the widget never loses a night's DEEP / LIGHT / AWAKE bars.
        const carried = sorted.map((e) => {
          if (e.stageSegments) return e;
          const donor = sorted.find(
            (o) => o !== e && o.stageSegments && isSameNight(o, e)
          );
          return donor ? { ...e, stageSegments: donor.stageSegments } : e;
        });
        const carriedAny = carried.some((e, i) => e !== sorted[i]);
        const deduped = dedupeEntries(carried);
        if (!carriedAny && deduped.length === entries.length) return;
        // Deferred: the store is still being created while this runs.
        setTimeout(() => {
          useSleepStore.setState({ entries: deduped });
        }, 0);
      },
    }
  )
);
