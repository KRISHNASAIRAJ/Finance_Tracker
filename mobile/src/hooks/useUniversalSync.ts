/**
 * useUniversalSync — cloud→local hydration for the modules that enqueue writes
 * but had no global pull hook.
 *
 * Covers `weekly_diary` and `career_events`. (Meals, sleep, habits, weight and
 * meal plans are already pulled by usePersonalSync; garage has its own
 * initializer; people / medications / offers have module hooks.)
 *
 * Pattern matches the existing hooks: flush the queue first, leave rows with
 * a pending local edit alone, merge the rest, and push brand-new local rows.
 */
import { useCallback, useEffect, useRef } from 'react';

import { supabase } from '../services/supabaseClient';
import { useAuth } from '../services/AuthProvider';
import { useDiaryStore, type DiaryEntry } from '../modules/diary/store';
import { useCareerStore, type CareerEvent } from '../modules/career/store';
import {
  useServiceIssuesStore,
  type ServiceIssue,
} from '../modules/garage/serviceIssuesStore';
import { reconcileById, waitForHydration } from '../services/reconcileList';

type AnyRow = DiaryEntry | CareerEvent | ServiceIssue;

function warnSuppressed(e: unknown): void {
  if (__DEV__) console.warn('[useUniversalSync] suppressed error', e);
}

interface Spec<T> {
  table: string;
  map: (row: Record<string, unknown>) => T;
  local: () => T[];
  set: (rows: T[]) => void;
  toRow: (item: T, userId: string) => Record<string, unknown>;
}

const SPECS: Spec<DiaryEntry | CareerEvent | ServiceIssue>[] = [
  {
    table: 'weekly_diary',
    map: (r) => ({
      id: r.id as string,
      weekYear: Number(r.week_year) || 0,
      weekNumber: Number(r.week_number) || 0,
      content: (r.content as string) ?? '',
      updatedAt: (r.updated_at as string) ?? '',
    }),
    local: () => useDiaryStore.getState().entries as DiaryEntry[],
    set: (rows) => useDiaryStore.setState({ entries: rows as DiaryEntry[] }),
    toRow: (e, userId) => {
      const item = e as DiaryEntry;
      return {
        id: item.id,
        user_id: userId,
        week_year: item.weekYear,
        week_number: item.weekNumber,
        content: item.content,
      };
    },
  },
  {
    table: 'career_events',
    map: (r) => ({
      id: r.id as string,
      name: (r.name as string) ?? '',
      date: (r.date as string) ?? '',
      type: ((r.type as string) ?? 'balance') as CareerEvent['type'],
      notes: (r.notes as string) ?? '',
    }),
    local: () => useCareerStore.getState().events as CareerEvent[],
    set: (rows) => useCareerStore.setState({ events: rows as CareerEvent[] }),
    toRow: (e, userId) => {
      const item = e as CareerEvent;
      return {
        id: item.id,
        user_id: userId,
        name: item.name,
        date: item.date,
        type: item.type,
        notes: item.notes,
      };
    },
  },
  {
    table: 'vehicle_service_issues',
    map: (r) => ({
      id: r.id as string,
      vehicle: (r.vehicle as string) ?? '',
      title: (r.title as string) ?? '',
      notes: (r.notes as string) ?? '',
      severity: ((r.severity as string) ?? 'medium') as ServiceIssue['severity'],
      status: ((r.status as string) ?? 'open') as ServiceIssue['status'],
      odometerKm: r.odometer_km === null || r.odometer_km === undefined
        ? null
        : Number(r.odometer_km) || null,
      createdAt: (r.created_at as string) ?? '',
      fixedAt: (r.fixed_at as string) ?? null,
    }),
    local: () => useServiceIssuesStore.getState().issues as ServiceIssue[],
    set: (rows) => useServiceIssuesStore.setState({ issues: rows as ServiceIssue[] }),
    toRow: (e, userId) => {
      const item = e as ServiceIssue;
      return {
        id: item.id,
        user_id: userId,
        vehicle: item.vehicle,
        title: item.title,
        notes: item.notes,
        severity: item.severity,
        status: item.status,
        odometer_km: item.odometerKm,
        created_at: item.createdAt,
        fixed_at: item.fixedAt,
      };
    },
  },
];

export function useUniversalSync() {
  const { user } = useAuth();
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;
    synced.current = true;
    pull(user.id).catch(() => {});
  }, [user]);

  const refresh = useCallback(async () => {
    if (user) await pull(user.id);
  }, [user]);

  return { refresh };
}

export async function pull(userId: string) {
  // Never merge before the persisted stores have hydrated — a late
  // hydration would overwrite the cloud merge and the screen would flash
  // cloud → stale → cloud (the initial pull runs exactly once).
  await Promise.all([
    waitForHydration(useDiaryStore),
    waitForHydration(useCareerStore),
    waitForHydration(useServiceIssuesStore),
  ]);

  try {
    const { processSyncQueue } = require('../services/syncQueue');
    await processSyncQueue(true);
  } catch (e) {
    /* offline — the next launch / CRUD retries */
    warnSuppressed(e);
  }

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require('../services/syncQueue');
    pendingIds = await getPendingEntityIds();
  } catch (e) {
    /* proceed without pending protection */
    warnSuppressed(e);
  }

  // Fetch all three tables in parallel, then apply back-to-back — the old
  // sequential awaits repainted each screen section as its table landed.
  const results = await Promise.all(
    SPECS.map((spec) => supabase.from(spec.table).select('*').eq('user_id', userId)),
  );

  for (let ri = 0; ri < SPECS.length; ri++) {
    const spec = SPECS[ri];
    const { data, error } = results[ri];
    if (error) {
      console.warn(`[UniversalSync] ${spec.table} pull failed:`, error.message);
      continue;
    }

    const cloudRows = (data ?? []) as Array<Record<string, unknown>>;
    // Cloud-wins reconcile via the shared helper: unchanged rows keep
    // their local refs, and a fully unchanged list returns the local
    // array itself so we skip setState (zero repaint on a no-op fetch).
    const localRows = spec.local() as AnyRow[];
    const cloudItems = cloudRows.map((row) => spec.map(row)) as AnyRow[];
    const merged = reconcileById(localRows, cloudItems, spec.table, pendingIds);
    if ((merged as unknown) !== (localRows as unknown)) {
      spec.set(merged);
    }

    // Rescue-enqueue only pending locals the cloud has never seen (rows
    // already in the queue). Non-pending missing rows were deleted on
    // web — re-enqueueing them would resurrect them.
    const cloudIds = new Set(cloudRows.map((r) => r.id as string));
    const missing = spec.local().filter(
      (item) => !cloudIds.has(item.id) && pendingIds.has(`${spec.table}|${item.id}`),
    );
    if (missing.length > 0) {
      try {
        const { enqueue } = require('../services/syncQueue');
        for (const item of missing) {
          await enqueue(spec.table, 'create', spec.toRow(item, userId));
        }
      } catch (e) {
        /* best-effort */
        warnSuppressed(e);
      }
    }
  }
}

export default useUniversalSync;
