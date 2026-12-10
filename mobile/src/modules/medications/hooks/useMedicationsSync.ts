/**
 * useMedicationsSync — Supabase pull/push sync for the medications module.
 * Mirrors useOffersSync: flush the local queue first, protect rows with
 * pending edits, merge cloud rows, push brand-new local-only rows.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../../services/supabaseClient';
import { useAuth } from '../../../services/AuthProvider';
import { useMedicationsStore, Medication, parseDoseTimes } from '../store';
import { reconcileById, waitForHydration } from '../../../services/reconcileList';

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

export function useMedicationsSync() {
  const { user } = useAuth();
  const [state, setState] = useState<SyncState>({
    loading: true,
    error: null,
    lastSyncAt: null,
  });
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;
    synced.current = true;
    pullMedications(user.id).then(() => {
      setState({ loading: false, error: null, lastSyncAt: new Date() });
    });
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    setState({ loading: true, error: null, lastSyncAt: null });
    await pullMedications(user.id);
    setState({ loading: false, error: null, lastSyncAt: new Date() });
  }, [user]);

  return { ...state, pullFromCloud };
}

export async function pullMedications(userId: string) {
  await waitForHydration(useMedicationsStore);
  try {
    const { processSyncQueue } = require('../../../services/syncQueue');
    await processSyncQueue(true);
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[useMedicationsSync] suppressed error', _e); }

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require('../../../services/syncQueue');
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useMedicationsSync] suppressed error', _e); }

  const { data, error } = await supabase
    .from('medications')
    .select('*')
    .eq('user_id', userId);

  if (error) {
    console.warn('[MedicationsSync] pull failed:', error.message);
    return;
  }

  const store = useMedicationsStore;

  if (data && data.length > 0) {
    const cloudItems: Medication[] = (data as Array<Record<string, unknown>>)
      .map((r) => ({
        id: r.id as string,
        name: (r.name as string) ?? '',
        dosage: (r.dosage as string) ?? '',
        times: parseDoseTimes(Array.isArray(r.times) ? (r.times as string[]) : []),
        notes: (r.notes as string) ?? '',
        active: r.active !== false,
      }))
      .filter((m) => m.name);
    const merged = reconcileById(store.getState().medications, cloudItems, 'medications', pendingIds);
    if (JSON.stringify(merged) !== JSON.stringify(store.getState().medications)) {
      store.setState({ medications: merged });
    }
  }

  // Push local-only rows (brand-new offline entries) missing in the cloud.
  const cloudIds = new Set((data ?? []).map((r: Record<string, unknown>) => r.id as string));
  const localOnly = store.getState().medications.filter((m) => !cloudIds.has(m.id));
  if (localOnly.length > 0) {
    const rows = localOnly.map((m) => ({
      id: m.id,
      user_id: userId,
      name: m.name,
      dosage: m.dosage || null,
      times: m.times,
      notes: m.notes || null,
      active: m.active,
      updated_at: new Date().toISOString(),
    }));
    supabase.from('medications').upsert(rows, { onConflict: 'id' }).then(({ error: e }) => {
      if (e) console.warn('[MedicationsSync] pushMissing medications:', e.message);
    });
  }
}
