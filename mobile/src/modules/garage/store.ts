/**
 * Garage module Zustand store — fuel fills, maintenance logs, and vehicle records
 * with persisted state and cross-module transaction linking.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFinanceStore } from '../finance/store';

/** Service types that count toward the next-service reminder calculation. */
const GENERAL_SERVICE_TYPES = new Set([
  'General Service',
  'General service',
  'general service',
  'general',
]);

/** True when this log's service type counts toward service reminders. */
export function isGeneralService(serviceType: string): boolean {
  return GENERAL_SERVICE_TYPES.has((serviceType || '').trim());
}

export interface ServiceReminderSettings {
  /** km between general services (default 3000). */
  intervalKm: number;
  /** months between services (default 3). */
  intervalMonths: number;
}

export interface FuelFill {
  id: string;
  vehicle: string;
  date: string;
  amount: number; // paise
  liters: number;
  pricePerLiter: number; // paise
  odometer: number;
  station?: string;
  note?: string;
  /** How it was paid: 'cash' | 'upi' | 'card' | 'hp_pay'. */
  paymentMode?: string;
}

export interface MaintenanceLog {
  id: string;
  vehicle: string;
  date: string;
  amount: number; // paise
  serviceType: string;
  odometer?: number; // km at service time
  notes?: string;
}

export interface VehicleRecord {
  id: string;
  name: string;
  make?: string;
  model?: string;
  year?: number;
}

interface GarageState {
  vehicles: string[];
  fills: FuelFill[];
  maintenance: MaintenanceLog[];
  /** Per-vehicle service reminder config, keyed by vehicle name. */
  serviceReminderSettings: Record<string, ServiceReminderSettings>;
  addVehicle: (name: string, userId?: string) => void;
  editVehicle: (oldName: string, newName: string, userId?: string) => void;
  deleteVehicle: (name: string, userId?: string) => void;
  setServiceReminderSettings: (vehicle: string, settings: Partial<ServiceReminderSettings>) => void;
  addFuelFill: (fill: Omit<FuelFill, 'id' | 'date'> & { date?: string }, userId?: string) => string;
  editFuelFill: (id: string, updated: Partial<FuelFill>, userId?: string) => void;
  deleteFuelFill: (id: string, userId?: string) => void;
  addMaintenanceLog: (log: Omit<MaintenanceLog, 'id' | 'date'> & { date?: string }, userId?: string) => string;
  editMaintenanceLog: (id: string, updated: Partial<MaintenanceLog>, userId?: string) => void;
  deleteMaintenanceLog: (id: string, userId?: string) => void;
  seedMaintenanceLogs: (vehicle: string, logs: Array<Omit<MaintenanceLog, 'id'>>) => void;
  getVehicleFills: (vehicle: string) => FuelFill[];
  getVehicleSpendTotal: (vehicle: string) => number;
  /** Price per liter (paise) of the most recent fill with a valid price, or 0. */
  getLastFuelPrice: (vehicle: string) => number;
}

function queueGarageSync(entity: string, operation: string, payload: Record<string, unknown>) {
  try {
    const { enqueue, processSyncQueue } = require('../../services/syncQueue');
    const action = operation === 'delete' ? 'delete' as const : 'create' as const;
    enqueue(entity, action, payload).finally(() => {
      processSyncQueue().catch((e: Error) => console.warn('[GarageStore] flush failed:', e));
    }).catch((e: Error) => console.warn('[GarageStore] enqueue failed:', e));
  } catch (e) { console.warn('[GarageStore] queueGarageSync failed:', e); }
}

function addFuelTransaction(userId: string | undefined, fill: FuelFill) {
  useFinanceStore.getState().addTransaction(
    {
      type: 'fuel_purchase',
      amount: fill.amount,
      currency: 'INR',
      category: 'Fuel',
      notes: `${Number(fill.liters).toFixed(2)}L Fuel`,
      source: 'manual',
      date: fill.date,
      paymentMode: fill.paymentMode || 'cash',
      // The stable link to the fill — the date+amount match breaks as soon as
      // one of them is edited.
      linkedVehicleId: fill.vehicle,
      linkedFuelFillId: fill.id,
    },
    userId
  );
}

/**
 * The HP Pay wallet id — the fuel payment mode that is paid from a wallet
 * instead of cash. The wallet balance follows the fuel log.
 */
export const HP_PAY_WALLET_ID = 'hp_pay';

/**
 * Move the HP Pay wallet balance by `deltaPaise` (negative = the wallet was
 * spent). The balance never goes below zero.
 */
function adjustHpPayWallet(deltaPaise: number, userId?: string) {
  if (!deltaPaise) return;
  try {
    const finance = useFinanceStore.getState();
    const wallet = finance.wallets.find((w) => w.id === HP_PAY_WALLET_ID);
    if (!wallet) return;
    const next = Math.max(0, wallet.amount + deltaPaise);
    finance.setWalletAmount(HP_PAY_WALLET_ID, next, userId);
  } catch (e) {
    console.warn('[GarageStore] HP Pay wallet adjust failed:', e);
  }
}

/**
 * Keep the linked fuel_purchase finance transaction in sync when a fuel fill
 * is edited or deleted (unified transactions spine).
 *
 * Matching key: the stable `linkedFuelFillId`. Older rows (logged before the
 * link existed) fall back to type + date + amount.
 */
function syncFuelTransaction(prevFill: FuelFill, newFill: FuelFill | undefined, userId?: string) {
  try {
    const financeState = useFinanceStore.getState();
    const tx = financeState.transactions.find((t) => {
      if (t.type !== 'fuel_purchase') return false;
      if (t.linkedFuelFillId) return t.linkedFuelFillId === prevFill.id;
      return t.date === prevFill.date && t.amount === prevFill.amount;
    });
    if (!tx) return;
    if (!newFill) {
      financeState.deleteTransaction(tx.id, userId);
    } else {
      const notes = `${Number(newFill.liters).toFixed(2)}L Fuel`;
      const amount = newFill.amount;
      const date = newFill.date;
      // Nothing changed → nothing to write (this also stops the two-way sync
      // from ping-ponging between the store and the fill).
      if (tx.amount === amount && tx.date === date && tx.notes === notes) return;
      financeState.editTransaction(
        tx.id,
        {
          amount,
          notes,
          date,
          paymentMode: newFill.paymentMode || tx.paymentMode,
          linkedVehicleId: newFill.vehicle,
          linkedFuelFillId: newFill.id,
        },
        userId
      );
    }
  } catch (e) {
    console.warn('[GarageStore] sync fuel transaction failed:', e);
  }
}

export const useGarageStore = create<GarageState>()(
  persist(
    (set, get) => ({
      vehicles: [],
      fills: [],
      maintenance: [],
      serviceReminderSettings: {},
      setServiceReminderSettings: (vehicle, settings) => {
        set((state) => ({
          serviceReminderSettings: {
            ...state.serviceReminderSettings,
            [vehicle]: {
              intervalKm: settings.intervalKm ?? state.serviceReminderSettings[vehicle]?.intervalKm ?? 3000,
              intervalMonths: settings.intervalMonths ?? state.serviceReminderSettings[vehicle]?.intervalMonths ?? 3,
            },
          },
        }));
        // Persist in user_settings (service_reminder_json, migration 0062)
        // so the intervals follow the user across devices instead of
        // living only in this device's AsyncStorage.
        queueGarageSync('user_settings', 'upsert', {
          user_id: null,
          service_reminder_json: JSON.stringify(get().serviceReminderSettings),
        });
      },
      addVehicle: (name, userId) => {
        set((state) => ({
          vehicles: [...state.vehicles, name],
        }));
        queueGarageSync('vehicles', 'upsert', { name, user_id: userId || null });
      },
      editVehicle: (oldName, newName, userId) => {
        set((state) => ({
          vehicles: state.vehicles.map((v) => (v === oldName ? newName : v)),
          fills: state.fills.map((f) => (f.vehicle === oldName ? { ...f, vehicle: newName } : f)),
          maintenance: state.maintenance.map((m) => (m.vehicle === oldName ? { ...m, vehicle: newName } : m)),
          serviceReminderSettings: newName in state.serviceReminderSettings || !(oldName in state.serviceReminderSettings)
            ? state.serviceReminderSettings
            : Object.fromEntries(
                Object.entries(state.serviceReminderSettings).map(([k, v]) => [k === oldName ? newName : k, v])
              ),
        }));
        queueGarageSync('vehicles', 'delete', { name: oldName, user_id: userId || null });
        queueGarageSync('vehicles', 'upsert', { name: newName, user_id: userId || null });
        // Renamed fills/logs must be re-enqueued or the cloud keeps the old
        // name and the pull resurrects them under it.
        for (const f of get().fills.filter((x) => x.vehicle === newName)) {
          queueGarageSync('fuel_fills', 'upsert', {
            id: f.id, user_id: userId || null, vehicle: f.vehicle, date: f.date,
            amount: f.amount, liters: f.liters, price_per_liter: f.pricePerLiter,
            odometer: f.odometer, station: f.station ?? null, note: f.note ?? null,
            payment_mode: f.paymentMode ?? 'cash',
          });
        }
        for (const m of get().maintenance.filter((x) => x.vehicle === newName)) {
          queueGarageSync('maintenance_logs', 'upsert', {
            id: m.id, user_id: userId || null, vehicle: m.vehicle, date: m.date,
            amount: m.amount, service_type: m.serviceType,
            odometer: m.odometer ?? null, notes: m.notes ?? null,
          });
        }
      },
      deleteVehicle: (name, userId) => {
        // Capture cloud cleanup targets before local state drops them.
        const removedFills = get().fills.filter((f) => f.vehicle === name);
        const removedLogs = get().maintenance.filter((m) => m.vehicle === name);
        set((state) => {
          const remainingSettings: Record<string, ServiceReminderSettings> = {};
          for (const [key, value] of Object.entries(state.serviceReminderSettings)) {
            if (key !== name) remainingSettings[key] = value;
          }
          return {
            vehicles: state.vehicles.filter((v) => v !== name),
            fills: state.fills.filter((f) => f.vehicle !== name),
            maintenance: state.maintenance.filter((m) => m.vehicle !== name),
            serviceReminderSettings: remainingSettings,
          };
        });
        queueGarageSync('vehicles', 'delete', { name, user_id: userId || null });
        for (const f of removedFills) {
          queueGarageSync('fuel_fills', 'delete', { id: f.id, user_id: userId || null });
        }
        for (const m of removedLogs) {
          queueGarageSync('maintenance_logs', 'delete', { id: m.id, user_id: userId || null });
        }
      },
      addFuelFill: (fill, userId) => {
        const newFill: FuelFill = {
          ...fill,
          id: Math.random().toString(36).substring(2, 9),
          date: fill.date || new Date().toISOString(),
          paymentMode: fill.paymentMode || 'cash',
        };
        set((state) => ({
          fills: [newFill, ...state.fills],
        }));
        addFuelTransaction(userId, newFill);
        // Paid from the HP Pay wallet → the wallet balance follows the log.
        if (newFill.paymentMode === HP_PAY_WALLET_ID) {
          adjustHpPayWallet(-newFill.amount, userId);
        }
        queueGarageSync('fuel_fills', 'upsert', {
          id: newFill.id,
          user_id: userId || null,
          vehicle: newFill.vehicle,
          date: newFill.date,
          amount: newFill.amount,
          liters: newFill.liters,
          price_per_liter: newFill.pricePerLiter,
          odometer: newFill.odometer,
          station: newFill.station ?? null,
          note: newFill.note ?? null,
          payment_mode: newFill.paymentMode ?? 'cash',
        });
        return newFill.id;
      },
      editFuelFill: (id, updated, userId) => {
        const prevFill = get().fills.find((f) => f.id === id);
        set((state) => ({
          fills: state.fills.map((f) => (f.id === id ? { ...f, ...updated } : f)),
        }));
        const fill = get().fills.find((f) => f.id === id);
        if (fill) {
          queueGarageSync('fuel_fills', 'upsert', {
            id: fill.id,
            user_id: userId || null,
            vehicle: fill.vehicle,
            date: fill.date,
            amount: fill.amount,
            liters: fill.liters,
            price_per_liter: fill.pricePerLiter,
            odometer: fill.odometer,
            station: fill.station ?? null,
            note: fill.note ?? null,
            payment_mode: fill.paymentMode ?? 'cash',
          });
          if (prevFill) syncFuelTransaction(prevFill, fill, userId);
          // Keep the HP Pay wallet in step with the edited fill.
          if (prevFill) {
            const wasHp = prevFill.paymentMode === HP_PAY_WALLET_ID;
            const isHp = fill.paymentMode === HP_PAY_WALLET_ID;
            if (wasHp && !isHp) adjustHpPayWallet(prevFill.amount, userId);
            else if (!wasHp && isHp) adjustHpPayWallet(-fill.amount, userId);
            else if (wasHp && isHp) adjustHpPayWallet(prevFill.amount - fill.amount, userId);
          }
        }
      },
      deleteFuelFill: (id, userId) => {
        const prevFill = get().fills.find((f) => f.id === id);
        set((state) => ({
          fills: state.fills.filter((f) => f.id !== id),
        }));
        if (prevFill) {
          syncFuelTransaction(prevFill, undefined, userId);
          // The fill is gone → the wallet gets the money back.
          if (prevFill.paymentMode === HP_PAY_WALLET_ID) {
            adjustHpPayWallet(prevFill.amount, userId);
          }
        }
        queueGarageSync('fuel_fills', 'delete', { id, user_id: userId || null });
        const { supabase } = require('../../services/supabaseClient');
        supabase.from('fuel_fills').delete().eq('id', id).then(({ error }: any) => {
          if (error) console.warn('[GarageStore] delete fill from Supabase failed:', error.message);
        });
      },
      addMaintenanceLog: (log, userId) => {
        const newLog: MaintenanceLog = {
          ...log,
          id: Math.random().toString(36).substring(2, 9),
          date: log.date || new Date().toISOString(),
        };
        set((state) => ({
          maintenance: [newLog, ...state.maintenance],
        }));
        queueGarageSync('maintenance_logs', 'upsert', {
          id: newLog.id,
          user_id: userId || null,
          vehicle: newLog.vehicle,
          date: newLog.date,
          amount: newLog.amount,
          service_type: newLog.serviceType,
          odometer: newLog.odometer ?? null,
          notes: newLog.notes ?? null,
        });
        return newLog.id;
      },
      editMaintenanceLog: (id, updated, userId) => {
        set((state) => ({
          maintenance: state.maintenance.map((m) => (m.id === id ? { ...m, ...updated } : m)),
        }));
        const log = get().maintenance.find((m) => m.id === id);
        if (log) {
          queueGarageSync('maintenance_logs', 'upsert', {
            id: log.id,
            user_id: userId || null,
            vehicle: log.vehicle,
            date: log.date,
            amount: log.amount,
            service_type: log.serviceType,
            odometer: log.odometer ?? null,
            notes: log.notes ?? null,
          });
        }
      },
      deleteMaintenanceLog: (id, userId) => {
        set((state) => ({
          maintenance: state.maintenance.filter((m) => m.id !== id),
        }));
        queueGarageSync('maintenance_logs', 'delete', { id, user_id: userId || null });
      },
      seedMaintenanceLogs: (vehicle, logs) => {
        const seeded: MaintenanceLog[] = logs.map((log) => ({
          ...log,
          vehicle,
          id: `seed-${Math.random().toString(36).substring(2, 9)}`,
        }));
        set((state) => ({
          maintenance: [...seeded, ...state.maintenance],
        }));
      },
      getVehicleFills: (vehicle) => {
        return get().fills.filter((f) => f.vehicle === vehicle);
      },
      getVehicleSpendTotal: (vehicle) => {
        const vehicleFills = get().fills.filter((f) => f.vehicle === vehicle);
        const vehicleMaint = get().maintenance.filter((m) => m.vehicle === vehicle);
        const fuelTotal = vehicleFills.reduce((sum, f) => sum + f.amount, 0);
        const maintTotal = vehicleMaint.reduce((sum, m) => sum + m.amount, 0);
        return fuelTotal + maintTotal;
      },
      getLastFuelPrice: (vehicle) => {
        const target = (vehicle || '').trim().toLowerCase();
        if (!target) return 0;
        const latest = get()
          .fills.filter(
            (f) => f.vehicle.trim().toLowerCase() === target && f.pricePerLiter > 0
          )
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
        return latest ? latest.pricePerLiter : 0;
      },
    }),
    {
      name: 'meridian-garage-storage-v8',
      storage: createJSONStorage(() => AsyncStorage),
      version: 2,
      migrate: (state: any) => ({
        ...state,
        serviceReminderSettings: state?.serviceReminderSettings ?? {},
      }),
    }
  )
);

/**
 * Compute the next service reminder for a vehicle.
 * Only 'General Service' logs count — other service types (oil change,
 * wash, insurance, etc.) do NOT reset the service clock.
 * Returns null when the vehicle has no general-service baseline yet.
 */
export function getNextServiceInfo(
  vehicle: string,
  maintenance: MaintenanceLog[],
  currentOdometer: number,
  settings?: ServiceReminderSettings,
): { dueKm: number | null; dueDate: Date; lastServiceDate: Date } | null {
  const general = maintenance
    .filter((m) => m.vehicle === vehicle && isGeneralService(m.serviceType))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  if (general.length === 0) return null;

  const lastService = general[0];
  const lastKm = typeof lastService.odometer === 'number' ? lastService.odometer : null;
  const lastDate = new Date(lastService.date);
  if (isNaN(lastDate.getTime())) return null;

  const intervalKm = settings?.intervalKm && settings.intervalKm > 0 ? settings.intervalKm : 3000;
  const intervalMonths = settings?.intervalMonths && settings.intervalMonths > 0 ? settings.intervalMonths : 3;

  const dueKm = typeof lastKm === 'number' && lastKm > 0 ? lastKm + intervalKm : null;
  const dueDate = new Date(lastDate.getFullYear(), lastDate.getMonth() + intervalMonths, lastDate.getDate());
  return { dueKm, dueDate, lastServiceDate: lastDate };
}

const SEED_FLAG_KEY = 'meridian-garage-seeded-v1';

/**
 * Km/l for every fill that has a usable previous odometer reading.
 *
 * A fill whose odometer is missing (the cloud merge coerces it to 0) or whose
 * odometer did not move has no measurable distance, so it is skipped. That
 * keeps a fill with no previous reading from producing a bogus 0.0 km/l and
 * poisoning the "worst efficiency" figure.
 */
export function perFillKmPerL(fills: FuelFill[]): { value: number; fill: FuelFill }[] {
  const sorted = [...fills].sort((a, b) => (a.odometer || 0) - (b.odometer || 0));
  const out: { value: number; fill: FuelFill }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prevOdo = sorted[i - 1].odometer;
    const currOdo = sorted[i].odometer;
    if (typeof prevOdo !== 'number' || typeof currOdo !== 'number') continue;
    const dist = currOdo - prevOdo;
    if (dist <= 0) continue;
    const fuel = sorted[i].liters;
    if (fuel > 0) {
      out.push({ value: parseFloat((dist / fuel).toFixed(1)), fill: sorted[i] });
    }
  }
  return out;
}

/**
 * One-time seed of the user's real historical services so km-based
 * service reminders have a baseline. Local-only (no cloud sync), guarded
 * by an AsyncStorage flag so it never runs twice.
 */
export async function seedGarageData(): Promise<void> {
  try {
    const flag = await AsyncStorage.getItem(SEED_FLAG_KEY);
    if (flag === 'done') return;
    const { vehicles, maintenance } = useGarageStore.getState();
    if (vehicles.length === 0 || maintenance.length > 0) return;

    const vehicle = vehicles[0];
    const seeds: Array<Omit<MaintenanceLog, 'id'>> = [
      { vehicle, serviceType: 'General Service', amount: 72700, odometer: 651, date: '2026-06-06T12:00:00+05:30', notes: '1st service' },
      { vehicle, serviceType: 'General Service', amount: 88700, odometer: 1605, date: '2026-07-03T12:00:00+05:30', notes: '2nd service' },
      { vehicle, serviceType: 'General Service', amount: 88700, odometer: 2620, date: '2026-08-07T12:00:00+05:30', notes: '3rd service' },
    ];
    useGarageStore.getState().seedMaintenanceLogs(vehicle, seeds);
    await AsyncStorage.setItem(SEED_FLAG_KEY, 'done');
    console.warn('[GarageStore] Seeded historical service logs:', seeds.length);
  } catch (e) {
    console.warn('[GarageStore] seedGarageData failed:', e);
  }
}
