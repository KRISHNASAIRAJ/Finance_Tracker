/**
 * useRealtimeSync — instant cross-device sync for the mobile app.
 *
 * The web app already invalidates its query cache from Supabase Realtime; the
 * phone only pulled on launch / screen focus, so a change made on the web took
 * until the next pull to appear. This subscribes once per signed-in user to a
 * single RLS-scoped channel (the same shape as the web hook) and, debounced,
 * re-runs the owning module's cloud pull for whatever tables changed.
 *
 * One channel with no table filter is deliberate: it is the most reliable
 * shape on the free tier, and the debounce (400 ms) collapses bursts from a
 * bulk edit into one pull per module.
 */
import { useEffect } from 'react';

import { useAuth } from './AuthProvider';
import { supabase } from './supabaseClient';

type ModuleKey =
  | 'finance'
  | 'tasks'
  | 'equity'
  | 'personal'
  | 'offers'
  | 'people'
  | 'medications'
  | 'garage'
  | 'ipos'
  | 'notes'
  | 'universal';

type Puller = (userId: string) => Promise<unknown>;

/**
 * Each module's existing standalone pull. Lazy `require`s keep the module
 * graph acyclic (these modules already import services).
 */
const PULLERS: Record<ModuleKey, Puller> = {
  finance: (id) => require('../modules/finance/hooks/useFinanceSync').syncNow(id),
  tasks: (id) => require('../modules/tasks/hooks/useTasksSync').syncTasksNow(id),
  equity: (id) => require('../modules/equity/hooks/useEquitySync').syncEquityNow(id),
  personal: (id) => require('../modules/personal/hooks/usePersonalSync').syncPersonalNow(id),
  offers: (id) => require('../modules/offers/hooks/useOffersSync').syncOffersNow(id),
  people: (id) => require('../modules/people/hooks/usePeopleSync').pullPeople(id),
  medications: (id) => require('../modules/medications/hooks/useMedicationsSync').pullMedications(id),
  garage: (id) => require('../modules/garage/hooks/useGarageSync').pullGarage(id),
  ipos: (id) => require('../modules/ipos/hooks/useIpoSync').pullIpoDecisions(id),
  notes: () => require('../modules/notes/store').useNotesStore.getState().syncNow(),
  universal: (id) => require('../hooks/useUniversalSync').pull(id),
};

/** Cloud table → the module pull that refreshes it. */
const TABLE_MODULES: Record<string, ModuleKey[]> = {
  // Finance
  transactions: ['finance'],
  credit_cards: ['finance'],
  bank_accounts: ['finance'],
  wallets: ['finance'],
  receivables: ['finance'],
  receive_logs: ['finance'],
  fixed_expenses: ['finance'],
  payzapp_loads: ['finance'],
  expected_incomes: ['finance'],
  category_budgets: ['finance'],
  // Shared settings (monthly budget + habit defs + action plans)
  user_settings: ['finance', 'personal'],
  // Tasks
  tasks: ['tasks'],
  // Equity
  holdings: ['equity'],
  investment_goals: ['equity'],
  portfolio_snapshots: ['equity'],
  fixed_deposits: ['equity'],
  loans: ['equity'],
  portfolio_action_plans: ['equity'],
  realized_trades: ['equity'],
  // Personal: goals, notes, meals, sleep, habits, lists
  goals: ['personal'],
  notes: ['personal'],
  recipes: ['personal'],
  diet_plans: ['personal'],
  meal_logs: ['personal'],
  meal_plans: ['personal'],
  weight_logs: ['personal'],
  sleep_logs: ['personal'],
  habit_logs: ['personal'],
  buy_list_items: ['personal'],
  grocery_items: ['personal'],
  routine_essentials: ['personal'],
  // Other modules
  offers: ['offers'],
  people: ['people'],
  medications: ['medications'],
  vehicles: ['garage'],
  fuel_fills: ['garage'],
  maintenance_logs: ['garage'],
  ipo_decisions: ['ipos'],
  // Notes v2
  note: ['notes'],
  folder: ['notes'],
  tag: ['notes'],
  note_tag: ['notes'],
  note_link: ['notes'],
  attachment: ['notes'],
  // Universal (diary / career / service issues)
  weekly_diary: ['universal'],
  career_events: ['universal'],
  vehicle_service_issues: ['universal'],
};

const DEBOUNCE_MS = 400;

export function useRealtimeSync(): void {
  const { user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const pending = new Set<string>();
    // One pull per module at a time. Without this, a burst of cloud
    // changes (or our own writes echoing back) could stack overlapping
    // pulls whose merges landed out of order — screens flickered between
    // snapshots. A change arriving mid-pull marks the module dirty and
    // triggers exactly one trailing pull when the current one settles.
    const running = new Set<ModuleKey>();
    const dirty = new Set<ModuleKey>();

    const runModule = async (mod: ModuleKey): Promise<void> => {
      if (running.has(mod)) {
        dirty.add(mod);
        return;
      }
      running.add(mod);
      try {
        do {
          dirty.delete(mod);
          await PULLERS[mod](userId);
        } while (dirty.has(mod));
      } catch (e) {
        __DEV__ && console.warn('[useRealtimeSync] module pull failed:', mod, e);
      } finally {
        running.delete(mod);
      }
    };

    const flush = () => {
      timer = null;
      const tables = [...pending];
      pending.clear();
      const modules = new Set<ModuleKey>();
      for (const table of tables) {
        for (const mod of TABLE_MODULES[table] ?? []) modules.add(mod);
      }
      for (const mod of modules) {
        void runModule(mod);
      }
    };

    const channel = supabase
      .channel(`rt-meridian-mobile-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload: any) => {
        if (!payload?.table) return;
        pending.add(payload.table);
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, DEBOUNCE_MS);
      })
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [userId]);
}
