/**
 * Garage sync hook — bidirectional sync of vehicles, fuel fills and maintenance
 * logs with Supabase, including seed data on first launch.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../services/supabaseClient";
import { useAuth } from "../../../services/AuthProvider";
import type { FuelFill, MaintenanceLog } from "../store";
import { BACKUP_VEHICLES, BACKUP_FILLS, BACKUP_MAINTENANCE } from "./backupData";
import { useGarageStore } from "../store";
import { reuseLocalRefs } from "../../../services/reconcileList";

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

let _hasSeeded = false;

export function useGarageSync() {
  const { user } = useAuth();
  const [state, setState] = useState<SyncState>({
    loading: true,
    error: null,
    lastSyncAt: null,
  });
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;

    const hydrateAndSync = () => {
      if (synced.current) return;
      synced.current = true;
      doFullSync(user.id);
    };

    if (useGarageStore.persist.hasHydrated()) {
      hydrateAndSync();
    } else {
      const unsub = useGarageStore.persist.onFinishHydration(() => {
        hydrateAndSync();
      });
      return unsub;
    }
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    _hasSeeded = true;
    setState({ loading: true, error: null, lastSyncAt: null });
    await doPull(user.id);
    setState({ loading: false, error: null, lastSyncAt: new Date() });
  }, [user]);

  return { ...state, pullFromCloud };
}

/** Re-pull the garage tables (realtime refresh). */
export async function pullGarage(userId: string) {
  _hasSeeded = true;
  await doPull(userId);
}

async function doFullSync(userId: string) {
  const store = useGarageStore;
  const state = store.getState();
  const isStoreEmpty = state.vehicles.length === 0 && state.fills.length === 0 && state.maintenance.length === 0;

  if (isStoreEmpty) {
    store.setState({
      vehicles: BACKUP_VEHICLES,
      fills: BACKUP_FILLS,
      maintenance: BACKUP_MAINTENANCE,
    });
    await Promise.all([
      seedFuelFills(userId),
      seedMaintenanceLogs(userId),
      seedVehicles(userId),
    ]);
  }

  await doPull(userId);
  _hasSeeded = true;
}

async function doPull(userId: string) {
  // Flush local pending ops FIRST so the pull can never resurrect stale cloud
  // data over edits the user just made (edits travel via the sync queue).
  try {
    const { processSyncQueue, getPendingEntityIds } = require("../../../services/syncQueue");
    await processSyncQueue(true);
    // Items enqueued while a run was already in flight are preserved but not
    // processed by that run — run once more so they reach the cloud before the
    // merge below decides which version is newer.
    if ((await getPendingEntityIds()).size > 0) {
      await processSyncQueue(true);
    }
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[useGarageSync] suppressed error', _e); }

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useGarageSync] suppressed error', _e); }

  // fuel_fills
  const { data: fillData, error: fillError } = await supabase
    .from("fuel_fills")
    .select("*")
    .eq("user_id", userId);

  if (!fillError) {
    const store = useGarageStore;
    const cloudRows = fillData ?? [];
    // Cloud-wins merge for fills (same ids → cloud version wins), EXCEPT rows
    // with pending local ops — their local state is newer and still unsynced.
    if (cloudRows.length > 0) {
      const cloudById = new Map(
        (cloudRows as Array<Record<string, unknown>>).map((r) => [
          r.id as string,
          {
            id: r.id as string,
            vehicle: r.vehicle as string ?? "",
            date: r.date as string ?? "",
            amount: r.amount as number ?? 0,
            liters: Number(r.liters) ?? 0,
            pricePerLiter: r.price_per_liter as number ?? 0,
            odometer: r.odometer as number ?? 0,
            station: r.station as string ?? undefined,
            note: r.note as string ?? undefined,
            paymentMode: (r.payment_mode as string) ?? "cash",
          } as FuelFill,
        ])
      );
      const local = store.getState().fills;
      const merged = local.map((f) => (pendingIds.has(`fuel_fills|${f.id}`) ? f : cloudById.get(f.id) ?? f));
      for (const [id, fill] of cloudById) {
        if (!local.some((f) => f.id === id) || pendingIds.has(`fuel_fills|${id}`)) {
          if (!merged.some((f) => f.id === id)) merged.push(fill);
        }
      }
      const reusedFills = reuseLocalRefs(local, merged);
      if (reusedFills !== local) {
        store.setState({ fills: reusedFills });
      }
    }
    // Push only fills missing in cloud (brand-new offline fills)
    const cloudIds = new Set(cloudRows.map((r: Record<string, unknown>) => r.id as string));
    const localOnly = store.getState().fills.filter((f: FuelFill) => !cloudIds.has(f.id));
    if (localOnly.length > 0) {
      const rows = localOnly.map((f: FuelFill) => ({
        id: f.id, user_id: userId, vehicle: f.vehicle, date: f.date,
        amount: f.amount, liters: f.liters, price_per_liter: f.pricePerLiter,
        odometer: f.odometer, station: f.station ?? null, note: f.note ?? null,
        payment_mode: f.paymentMode ?? 'cash',
      }));
      supabase.from("fuel_fills").upsert(rows, { onConflict: "id" }).then(({ error }) => {
        if (error) console.warn('[GarageSync] pushMissing fuel_fills:', error.message);
      });
    }
  } else if (!_hasSeeded) {
    await seedFuelFills(userId);
  }

  // maintenance_logs
  const { data: maintData, error: maintError } = await supabase
    .from("maintenance_logs")
    .select("*")
    .eq("user_id", userId);

  if (!maintError) {
    const store = useGarageStore;
    const cloudRows = maintData ?? [];
    // Cloud-wins merge for maintenance, EXCEPT rows with pending local ops —
    // their local state is newer and still waiting to sync.
    if (cloudRows.length > 0) {
      const cloudById = new Map(
        (cloudRows as Array<Record<string, unknown>>).map((r) => [
          r.id as string,
          {
            id: r.id as string,
            vehicle: r.vehicle as string ?? "",
            date: r.date as string ?? "",
            amount: r.amount as number ?? 0,
            serviceType: r.service_type as string ?? "",
            odometer: r.odometer as number ?? undefined,
            notes: r.notes as string ?? undefined,
          } as MaintenanceLog,
        ])
      );
      const state = store.getState();
      const local = state.maintenance;
      const merged = local.map((m) => (pendingIds.has(`maintenance_logs|${m.id}`) ? m : cloudById.get(m.id) ?? m));
      for (const [id, log] of cloudById) {
        if (!local.some((m) => m.id === id) || pendingIds.has(`maintenance_logs|${id}`)) {
          if (!merged.some((m) => m.id === id)) merged.push(log);
        }
      }
      const reusedMaint = reuseLocalRefs(local, merged);
      if (reusedMaint !== local) {
        store.setState({ maintenance: reusedMaint });
      }
    }
    // Push only maintenance missing in cloud
    const cloudIds = new Set(cloudRows.map((r: Record<string, unknown>) => r.id as string));
    const localOnly = store.getState().maintenance.filter((m: MaintenanceLog) => !cloudIds.has(m.id));
    if (localOnly.length > 0) {
      const rows = localOnly.map((m: MaintenanceLog) => ({
        id: m.id, user_id: userId, vehicle: m.vehicle, date: m.date,
        amount: m.amount, service_type: m.serviceType, notes: m.notes ?? null,
        odometer: m.odometer ?? null,
      }));
      supabase.from("maintenance_logs").upsert(rows, { onConflict: "id" }).then(({ error }) => {
        if (error) console.warn('[GarageSync] pushMissing maintenance_logs:', error.message);
      });
    }
  } else if (!_hasSeeded) {
    await seedMaintenanceLogs(userId);
  }

  // vehicles — query Supabase, but vehicles table may not exist; skip on error
  const { data: vehicleData, error: vehicleError } = await supabase
    .from("vehicles")
    .select("*")
    .eq("user_id", userId);

  if (!vehicleError) {
    const store = useGarageStore;
    const state = store.getState();
    const cloudRows = vehicleData ?? [];
    const cloudNames = (cloudRows as Array<Record<string, unknown>>).map((r) => r.name as string);
    // Cloud-wins replace (the old union resurrected renamed/deleted
    // vehicles forever) — but keep the local list while a vehicle op is
    // still queued, since name-keyed ops can't be matched by id.
    let vehiclesPending = false;
    try {
      const { hasPendingEntity } = require("../../../services/syncQueue");
      vehiclesPending = await hasPendingEntity('vehicles');
    } catch (_e) { /* proceed with cloud list */  __DEV__ && console.warn('[useGarageSync] suppressed error', _e); }
    if (!vehiclesPending) {
      if (JSON.stringify(cloudNames) !== JSON.stringify(state.vehicles)) {
        store.setState({ vehicles: cloudNames });
      }
    } else {
      const merged = [...new Set([...state.vehicles, ...cloudNames])];
      if (merged.length !== state.vehicles.length) {
        store.setState({ vehicles: merged });
      }
    }
    // Push only vehicles missing in cloud (upsert by user_id+name)
    const localOnly = state.vehicles.filter((v: string) => !cloudNames.includes(v));
    if (localOnly.length > 0) {
      const existingByNames = new Map(
        (cloudRows as Array<Record<string, unknown>>).map((r) => [r.name as string, r.id as string])
      );
      const rows = localOnly.map((v: string) => ({
        id: existingByNames.get(v) ?? `vehicle-${v.replace(/\s+/g, '-').toLowerCase()}-${userId.slice(0, 6)}`,
        user_id: userId, name: v,
      }));
      supabase.from("vehicles").upsert(rows, { onConflict: "user_id,name" }).then(({ error }) => {
        if (error) console.warn('[GarageSync] pushMissing vehicles:', error.message);
      });
    }
  } else if (!_hasSeeded) {
    await seedVehicles(userId);
  }

  // Service-reminder intervals (user_settings.service_reminder_json,
  // migration 0062) — pull unless a settings write is still queued.
  try {
    const { hasPendingEntity } = require("../../../services/syncQueue");
    if (!(await hasPendingEntity('user_settings'))) {
      const { data: settingsData, error: settingsErr } = await supabase
        .from("user_settings")
        .select("service_reminder_json")
        .eq("user_id", userId)
        .maybeSingle();
      const raw = !settingsErr ? (settingsData as Record<string, unknown> | null)?.service_reminder_json as string | null : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object'
          && JSON.stringify(parsed) !== JSON.stringify(useGarageStore.getState().serviceReminderSettings)) {
          useGarageStore.setState({ serviceReminderSettings: parsed });
        }
      }
    }
  } catch (_e) { /* best-effort */  __DEV__ && console.warn('[useGarageSync] suppressed error', _e); }
}

export function GarageSyncInitializer() {
  useGarageSync();
  return null;
}

async function seedFuelFills(userId: string) {
  const store = useGarageStore;
  const state = store.getState();
  const items = state.fills as FuelFill[];
  if (items.length === 0) return;
  const rows = items.map((f) => ({
    id: f.id, user_id: userId, vehicle: f.vehicle, date: f.date,
    amount: f.amount, liters: f.liters, price_per_liter: f.pricePerLiter,
    odometer: f.odometer, station: f.station ?? null, note: f.note ?? null,
    payment_mode: f.paymentMode ?? 'cash',
  }));
  supabase.from("fuel_fills").upsert(rows, { onConflict: "id" }).then(({ error }) => {
    if (error) console.warn('[GarageSync] seed fuel_fills:', error.message);
  });
}

async function seedMaintenanceLogs(userId: string) {
  const store = useGarageStore;
  const state = store.getState();
  const items = state.maintenance as MaintenanceLog[];
  if (items.length === 0) return;
  const rows = items.map((m) => ({
    id: m.id, user_id: userId, vehicle: m.vehicle, date: m.date,
    amount: m.amount, service_type: m.serviceType, notes: m.notes ?? null,
    odometer: m.odometer ?? null,
  }));
  supabase.from("maintenance_logs").upsert(rows, { onConflict: "id" }).then(({ error }) => {
    if (error) console.warn('[GarageSync] seed maintenance_logs:', error.message);
  });
}

async function seedVehicles(userId: string) {
  const store = useGarageStore;
  const state = store.getState();
  const items = state.vehicles as string[];
  if (items.length === 0) return;
  const rows = items.map((v) => ({
    id: Math.random().toString(36).substring(2, 9),
    user_id: userId, name: v,
  }));
  supabase.from("vehicles").upsert(rows).then(({ error }) => {
    if (error) console.warn('[GarageSync] seed vehicles:', error.message);
  });
}
