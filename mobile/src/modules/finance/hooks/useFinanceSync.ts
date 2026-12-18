/**
 * useFinanceSync — syncs the finance store with Supabase via the offline
 * sync queue and seeds demo data when the store is empty.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { supabase } from "../../../services/supabaseClient";
import { hasPendingForEntity } from "../../../services/pendingRegistry";
import { reconcileById, waitForHydration } from "../../../services/reconcileList";
import { useAuth } from "../../../services/AuthProvider";
import type {
  Transaction,
  CreditCard,
  Receivable,
  BankAccount,
  Wallet,
  FixedExpense,
  ExpectedIncome,
  CategoryBudget,
  ReceiveLogEntry,
} from "../store";
import {
  parseCardEmis,
  mergeReceiveLogEntries,
  receiveLogFromRow,
  receiveLogToRow,
} from "../store";

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

interface PayzappLoad {
  id: string;
  amount: number;
  date: string;
}

export function useFinanceSync() {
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

    // Wait for store hydration before pulling — otherwise a fresh install
    // (empty persisted store) or slow hydration could race the pull and
    // leave the store empty even though cloud has data.
    const storeModule = require("../store");
    const store = storeModule.useFinanceStore;
    if (store.persist && store.persist.hasHydrated && store.persist.hasHydrated()) {
      hydrateAndSync();
    } else if (store.persist && store.persist.onFinishHydration) {
      const unsub = store.persist.onFinishHydration(() => hydrateAndSync());
      return unsub;
    } else {
      hydrateAndSync();
    }
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    setState({ loading: true, error: null, lastSyncAt: null });
    await doPull(user.id);
    setState({ loading: false, error: null, lastSyncAt: new Date() });
  }, [user]);

  // Fresh data whenever the app comes back: a socket that dropped while the
  // app was in the background used to leave the finance screen stale until
  // the user tapped sync (several times). Throttled so tab switches don't
  // hammer the network.
  const lastAutoPull = useRef(0);
  useEffect(() => {
    if (!user) return undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (Date.now() - lastAutoPull.current < 120_000) return;
      lastAutoPull.current = Date.now();
      doPull(user.id).catch(() => {});
    });
    return () => sub.remove();
  }, [user?.id]);

  return { ...state, pullFromCloud };
}

/**
 * Recovery path: overwrite local rows with the cloud versions WITHOUT
 * flushing the local queue first. Used once after a bad local restore so the
 * restored stale rows cannot be pushed back over good cloud data. Pending
 * local writes are still protected (same reconcile as the normal pull) —
 * only the pre-pull flush is skipped.
 */
export async function forcePullFinance(userId: string): Promise<void> {
  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useFinanceSync] suppressed error', _e); }
  const results = await Promise.all(
    TABLE_MAP.map((table) =>
      supabase.from(table.supabaseTable).select('*').eq('user_id', userId),
    ),
  );
  for (let i = 0; i < TABLE_MAP.length; i++) {
    const table = TABLE_MAP[i];
    const { data, error } = results[i];
    if (error) {
      console.warn('[FinanceSync] force pull failed:', table.supabaseTable, error.message);
      continue;
    }
    table.mergeIntoStore((data ?? []) as Record<string, unknown>[], pendingIds);
  }
}

export async function syncNow(userId: string): Promise<SyncState> {
  const state: SyncState = { loading: true, error: null, lastSyncAt: null };
  await doPull(userId);
  state.loading = false;
  state.lastSyncAt = new Date();
  return state;
}

function processSyncQueueNow() {
  const { processSyncQueue } = require("../../../services/syncQueue");
  return processSyncQueue(true);
}

async function flushQueueForce() {
  try {
    await processSyncQueueNow();
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[useFinanceSync] suppressed error', _e); }
}

async function doFullSync(userId: string) {
  try {
    await processSyncQueueNow();
  } catch (_e) { /* sync attempt fails silently — will retry on next CRUD */  __DEV__ && console.warn('[useFinanceSync] suppressed error', _e); }
  await doPull(userId);
  // Apply one-time fixed-expense due-date fixes (1st / last-day, Emergency
  // Fund SIP) AFTER the cloud pull so they edit real data, then flush the
  // enqueued updates back to the cloud.
  try {
    const { seedFixedExpenseFixesV3, seedFixedExpenseFixesV4, seedFixedExpenseFixesV5, applyScheduledFixedExpenseChanges, applyDueCardEmis, activateInvescoFlexiCapSIP, repairInvescoPaidState, dedupeFixedExpenses } = require("../store");
    await seedFixedExpenseFixesV3(userId);
    await seedFixedExpenseFixesV4(userId);
    // Edelweiss Recent IPO Fund SIP ₹1,000 — seeded parked until 2027-01-01.
    await seedFixedExpenseFixesV5(userId);
    // Applies the armed 2027-01-01 amount changes on the first boot on/after
    // that date; exits immediately otherwise.
    await applyScheduledFixedExpenseChanges(userId);
    // Activate the Invesco Flexi Cap SIP as a live ₹1,000 monthly obligation
    // (last, so it wins over any parked/dormant state above).
    await activateInvescoFlexiCapSIP(userId);
    // Restore a paid month the activation may have cleared (one-time).
    await repairInvescoPaidState(userId);
    // Collapse same-name duplicates (e.g. two "Electricity Bill" rows from a
    // cross-device restore) after all seeds, keeping the paid/current row.
    await dedupeFixedExpenses(userId);
    // A settled card keeps its old due date forever otherwise: once the
    // billing date has crossed with nothing left to pay, roll it forward.
    require("../store").useFinanceStore.getState().rollCardDueDates(userId);
    // Post any due card-EMI charges (idempotent by deterministic tx id).
    await applyDueCardEmis(userId);
    await processSyncQueueNow();
  } catch (_e) { /* seed is guarded by its own flag */  __DEV__ && console.warn('[useFinanceSync] suppressed error', _e); }
}

/**
 * One table fetch with two retries: a flaky network used to leave the whole
 * pull half-empty (some tables errored and were skipped) until the user
 * tapped sync again.
 */
async function fetchTableRows(supabaseTable: string, userId: string) {
  let last: { data: unknown[] | null; error: { message: string } | null } = { data: null, error: null };
  for (let attempt = 0; attempt < 3; attempt++) {
    last = await supabase.from(supabaseTable).select("*").eq("user_id", userId);
    if (!last.error) return last;
    await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
  }
  return last;
}
async function doPull(userId: string) {  // Flush local changes to the cloud FIRST, then pull. Without this the pull
  // reads stale cloud data and resurrects rows the user deleted/edited locally.
  await flushQueueForce();

  // Rows with pending local ops must NOT be overwritten by the cloud — their
  // local state is newer and still waiting to sync. Pulling them back would
  // undo the user's edits (paid status reverting, deleted rows reappearing).
  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useFinanceSync] suppressed error', _e); }

  // Merge-time pending re-check: edits landing during the fetch must be
  // protected too — union the synchronous registry once here and pass the
  // shared set to every table merge (reconcileById also unions per-merge
  // via peekPending, so an edit landing mid-pass is still covered).
  const { unionPeekPendingInto } = require("../../../services/pendingRegistry");
  unionPeekPendingInto(pendingIds);

  // Fetch every table in parallel, then merge back-to-back in one
  // synchronous pass. The old sequential awaits repainted the UI table by
  // table (visible flicker on open) and summed every round-trip's latency.
  const results = await Promise.all(
    TABLE_MAP.map((table) => fetchTableRows(table.supabaseTable, userId)),
  );
  for (let i = 0; i < TABLE_MAP.length; i++) {
    const table = TABLE_MAP[i];
    const { data, error } = results[i];

    if (error) {
      console.warn('[FinanceSync] doPull error:', table.supabaseTable, error.message);
      continue;
    }

    const rows = (data ?? []) as Record<string, unknown>[];

    table.mergeIntoStore(rows, pendingIds);

    // Push only rows that are missing in cloud (brand-new offline rows).
    // Existing rows are never overwritten here — edits travel through the
    // never-drop sync queue, and the cloud-wins merge above keeps the app
    // in sync with the cloud.
    if (table.pushMissing) {
      table.pushMissing(userId, rows);
    } else {
      pushMissingRows(table, userId, rows);
    }
  }

  const now = new Date().toISOString();
  const storeModule = require("../store");
  const prevFinanceSync = storeModule.useFinanceStore.getState().lastSyncedAt;
  if (!prevFinanceSync || Date.now() - new Date(prevFinanceSync).getTime() > 60000) {
    storeModule.useFinanceStore.getState().setLastSyncedAt(now);
  }
}

function getStore() {
  const storeModule = require("../store");
  return storeModule.useFinanceStore;
}

interface SyncTable {
  supabaseTable: string;
  /** Cloud-wins merge (reconcileById): matching rows are replaced by cloud
   *  values, brand-new cloud rows are added, and locals missing from the
   *  cloud are dropped (deleted on the other device) — EXCEPT rows with a
   *  pending local op, which keep their local version. */
  mergeIntoStore: (rows: Record<string, unknown>[], pendingIds: Set<string>) => void;
  /** Map local store items to cloud rows. */
  toRows: (userId: string, items: any[]) => Record<string, unknown>[];
  /** Get the local items for this table from the store. */
  getLocalItems: () => any[];
  /** Push local-only rows (ids missing from cloud) to Supabase. */
  pushMissing?: (userId: string, cloudRows: Record<string, unknown>[]) => void;
}

/**
 * Build a cloud-wins merge for any table. fromRow maps a cloud row → local
 * item. Delegates to reconcileById (the shared merge every other module
 * uses): cloud rows replace matching locals, brand-new cloud rows are
 * added, locals missing from the cloud are dropped — EXCEPT rows with a
 * pending local op. reconcileById returns the caller's own array when
 * nothing changed, so no-op pulls never repaint (the open-app flicker fix
 * is preserved), and it unions the synchronous pending registry at merge
 * time, so an edit made during the fetch can never be overwritten by the
 * stale cloud row (the new → old → new flip-flop fix).
 *
 * The previous inline merge was add-only: it kept locals missing from the
 * cloud forever and pushMissingRows then resurrected them — wallet edits
 * made on web (e.g. zeroing a balance) never reached the phone, and
 * web-deleted wallets kept reappearing.
 */
function makeMerge(
  getLocal: () => any[],
  setLocal: (items: any[]) => void,
  fromRow: (r: Record<string, unknown>) => any,
  entity: string
) {
  return (rows: Record<string, unknown>[], pendingIds: Set<string>) => {
    const local = getLocal();
    const cloudItems = rows.map(fromRow);
    const merged = reconcileById(local, cloudItems, entity, pendingIds);
    if (merged !== local) setLocal(merged);
  };
}

function pushMissingRows(table: SyncTable, userId: string, cloudRows: Record<string, unknown>[]) {
  const local = table.getLocalItems();
  if (local.length === 0) return;
  // Only push rows that do NOT exist in cloud — brand-new offline rows.
  // Edits to existing rows travel through the never-drop sync queue, so
  // stale local data can never overwrite the cloud (cloud is the truth
  // for rows it already has).
  const cloudIds = new Set(cloudRows.map((r) => r.id as string));
  const missing = local.filter((item) => !cloudIds.has(item.id));
  if (missing.length === 0) return;
  const rows = table.toRows(userId, missing);
  supabase.from(table.supabaseTable).upsert(rows, { onConflict: "id" }).then(({ error }) => {
    if (error) console.warn(`[FinanceSync] pushMissing ${table.supabaseTable}:`, error.message);
  });
}

const TABLE_MAP: SyncTable[] = [
  {
    supabaseTable: "transactions",
    mergeIntoStore: makeMerge(
      () => getStore().getState().transactions as Transaction[],
      (items) => getStore().setState({ transactions: items }),
      // Cloud rows are snake_case; local Transaction is camelCase. Casting
      // the raw row made paymentMode/linked* invisible after a pull.
      (r) => ({
        id: r.id as string,
        type: r.type as Transaction["type"],
        amount: r.amount as number ?? 0,
        currency: (r.currency as string) ?? "INR",
        date: r.date as string ?? "",
        category: r.category as string ?? "",
        notes: (r.notes as string) ?? undefined,
        source: (r.source as Transaction["source"]) ?? "manual",
        paymentMode: (r.payment_mode as string) ?? undefined,
        linkedCardId: (r.linked_card_id as string) ?? undefined,
        linkedVehicleId: (r.linked_vehicle_id as string) ?? undefined,
        linkedFuelFillId: (r.linked_fuel_fill_id as string) ?? undefined,
        linkedAccountId: (r.linked_account_id as string) ?? undefined,
        linkedHoldingId: (r.linked_holding_id as string) ?? undefined,
      }),
      "transactions"
    ),
    getLocalItems: () => getStore().getState().transactions as Transaction[],
    toRows(userId, items) {
      return (items as Transaction[]).map((t) => ({
        id: t.id, user_id: userId, type: t.type, amount: t.amount,
        currency: t.currency, date: t.date, category: t.category,
        notes: t.notes ?? null, source: t.source,
        payment_mode: t.paymentMode ?? null,
        linked_card_id: (t as any).linkedCardId ?? null,
        linked_vehicle_id: (t as any).linkedVehicleId ?? null,
        linked_fuel_fill_id: (t as any).linkedFuelFillId ?? null,
        linked_account_id: (t as any).linkedAccountId ?? null,
        linked_holding_id: (t as any).linkedHoldingId ?? null,
      }));
    },
  },
  {
    supabaseTable: "credit_cards",
    mergeIntoStore: makeMerge(
      () => getStore().getState().cards as CreditCard[],
      (items) => getStore().setState({ cards: items }),
      (r) => ({
        id: r.id as string,
        name: r.name as string,
        network: (r.network as CreditCard["network"]) ?? "VISA",
        endingWith: r.ending_with as string ?? "",
        billingDay: r.billing_day as number ?? 1,
        balance: r.balance as number ?? 0,
        dueDate: r.due_date as string ?? "",
        bank: r.bank as string,
        cardLimit: r.card_limit as number,
        currentOutstanding: r.current_outstanding as number,
        billAmount: r.bill_amount as number ?? 0,
        paidAmount: r.paid_amount as number ?? 0,
        annualCharge: r.annual_charge as number ?? 0,
        annualChargeDate: r.annual_charge_date as string ?? undefined,
        isLtf: r.is_ltf as boolean ?? false,
        points: r.points as number ?? 0,
        emis: parseCardEmis(r.emis_json),
      }),
      "credit_cards"
    ),
    getLocalItems: () => getStore().getState().cards as CreditCard[],
    toRows(userId, items) {
      return (items as CreditCard[]).map((c) => ({
        id: c.id, user_id: userId, name: c.name, network: c.network,
        ending_with: c.endingWith, billing_day: c.billingDay,
        balance: c.balance, due_date: c.dueDate,
        bank: c.bank, card_limit: c.cardLimit,
        current_outstanding: c.currentOutstanding,
        bill_amount: c.billAmount ?? 0, paid_amount: c.paidAmount ?? 0,
        annual_charge: c.annualCharge ?? 0,
        annual_charge_date: c.annualChargeDate ?? null,
        is_ltf: c.isLtf ?? false,
        points: c.points ?? 0,
        emis_json: JSON.stringify(c.emis ?? []),
      }));
    },
  },
  {
    supabaseTable: "bank_accounts",
    mergeIntoStore: makeMerge(
      () => getStore().getState().accounts as BankAccount[],
      (items) => getStore().setState({ accounts: items }),
      (r) => r as unknown as BankAccount,
      "bank_accounts"
    ),
    getLocalItems: () => getStore().getState().accounts as BankAccount[],
    toRows(userId, items) {
      return (items as BankAccount[]).map((a) => ({
        id: a.id, user_id: userId, title: a.title, amount: a.amount,
      }));
    },
  },
  {
    supabaseTable: "wallets",
    mergeIntoStore: makeMerge(
      () => getStore().getState().wallets as Wallet[],
      (items) => getStore().setState({ wallets: items }),
      (r) => ({
        id: r.id as string,
        name: r.name as string ?? "",
        amount: (r.amount as number) ?? 0,
      }),
      "wallets"
    ),
    getLocalItems: () => getStore().getState().wallets as Wallet[],
    toRows(userId, items) {
      return (items as Wallet[]).map((w) => ({
        id: w.id, user_id: userId, name: w.name, amount: w.amount,
      }));
    },
  },
  {
    supabaseTable: "receivables",
    mergeIntoStore: makeMerge(
      () => getStore().getState().receivables as Receivable[],
      (items) => getStore().setState({ receivables: items }),
      (r) => ({
        id: r.id as string,
        personName: r.person_name as string ?? "",
        amount: r.amount as number ?? 0,
        paidAmount: (r.paid_amount as number) ?? 0,
        cashback: (r.cashback as number) ?? 0,
        dueDate: r.due_date as string ?? "",
        note: r.note as string ?? undefined,
        type: (r.type as "lent" | "borrowed") ?? "lent",
        status: (r.status as "pending" | "partial" | "paid") ?? "pending",
      }),
      "receivables"
    ),
    getLocalItems: () => getStore().getState().receivables as Receivable[],
    toRows(userId, items) {
      return (items as Receivable[]).map((r) => ({
        id: r.id, user_id: userId, person_name: r.personName, amount: r.amount,
        due_date: r.dueDate, note: r.note ?? null, type: r.type, status: r.status ?? 'pending',
        paid_amount: r.paidAmount ?? 0, cashback: r.cashback ?? 0,
      }));
    },
  },
  {
    // Receive log backup: append-only, so this uses the union merge (never
    // drops local-only or cloud-only entries) instead of cloud-wins. The
    // default pushMissing below uploads the pre-cloud local log on the
    // first sync after this table exists.
    supabaseTable: "receive_logs",
    mergeIntoStore(rows: Record<string, unknown>[], pendingIds: Set<string>) {
      const store = getStore();
      const local = store.getState().receiveLog as ReceiveLogEntry[];
      const merged = mergeReceiveLogEntries(local, rows.map(receiveLogFromRow), pendingIds);
      if (merged !== local) store.setState({ receiveLog: merged });
    },
    getLocalItems: () => getStore().getState().receiveLog as ReceiveLogEntry[],
    toRows(userId, items) {
      return (items as ReceiveLogEntry[]).map((e) => receiveLogToRow(e, userId));
    },
  },
  {
    supabaseTable: "fixed_expenses",
    mergeIntoStore: makeMerge(
      () => getStore().getState().fixedExpenses as FixedExpense[],
      (items) => getStore().setState({ fixedExpenses: items }),
      (r) => ({
        id: r.id as string,
        name: r.name as string ?? "",
        amount: r.amount as number ?? 0,
        billingDay: r.billing_day as number ?? 1,
        category: r.category as string ?? "",
        lastPaidMonth: r.last_paid_month as string ?? "",
        dueDate: r.due_date as string ?? "",
        startsOn: (r.starts_on as string | null) ?? undefined,
      }),
      "fixed_expenses"
    ),
    getLocalItems: () => getStore().getState().fixedExpenses as FixedExpense[],
    toRows(userId, items) {
      return (items as FixedExpense[]).map((f) => ({
        id: f.id, user_id: userId, name: f.name, amount: f.amount,
        billing_day: f.billingDay, category: f.category,
        last_paid_month: f.lastPaidMonth, due_date: f.dueDate,
        starts_on: f.startsOn ?? null,
      }));
    },
  },
  {
    supabaseTable: "payzapp_loads",
    mergeIntoStore: makeMerge(
      () => getStore().getState().payzappLoads as PayzappLoad[],
      (items) => getStore().setState({ payzappLoads: items }),
      (r) => r as unknown as PayzappLoad,
      "payzapp_loads"
    ),
    getLocalItems: () => getStore().getState().payzappLoads as PayzappLoad[],
    toRows(userId, items) {
      return (items as PayzappLoad[]).map((p) => ({
        id: p.id, user_id: userId, amount: p.amount, date: p.date,
      }));
    },
  },
  {
    supabaseTable: "expected_incomes",
    mergeIntoStore: makeMerge(
      () => getStore().getState().expectedIncomes as ExpectedIncome[],
      (items) => getStore().setState({ expectedIncomes: items }),
      (r) => ({
        id: r.id as string,
        name: r.name as string ?? "",
        amount: r.amount as number ?? 0,
        notes: (r.notes as string) || undefined,
        date: r.date as string ?? "",
      }),
      "expected_incomes"
    ),
    getLocalItems: () => getStore().getState().expectedIncomes as ExpectedIncome[],
    toRows(userId, items) {
      return (items as ExpectedIncome[]).map((e) => ({
        id: e.id, user_id: userId, name: e.name, amount: e.amount,
        notes: e.notes ?? null, date: e.date,
      }));
    },
  },
  {
    supabaseTable: "user_settings",
    mergeIntoStore(rows: Record<string, unknown>[]) {
      const store = getStore();
      const row = rows[0] as Record<string, unknown> | undefined;
      if (row && typeof row.monthly_budget === 'number'
        && (row.monthly_budget as number) !== store.getState().monthlyBudget
        // user_settings ops are id-less, so the id-keyed pending snapshot
        // can never match them — check the synchronous registry at merge
        // time or a budget edit made during the fetch flips back to the
        // stale cloud value (then forward again after the push lands).
        && !hasPendingForEntity("user_settings")) {
        // Direct setState: the setMonthlyBudget ACTION writes back to the
        // cloud (previously a null-user upsert that errored silently and
        // could clobber a queued offline budget change).
        store.setState({ monthlyBudget: row.monthly_budget as number });
      }
    },
    getLocalItems: () => [],
    toRows() { return []; },
    pushMissing(userId: string) {
      const store = getStore();
      const budget = store.getState().monthlyBudget;
      supabase.from("user_settings").upsert({
        user_id: userId, monthly_budget: budget ?? 0,
      }, { onConflict: "user_id" }).then(({ error }) => {
        if (error) console.warn('[FinanceSync] pushMissing user_settings:', error.message);
      });
    },
  },
  {
    supabaseTable: "category_budgets",
    mergeIntoStore: makeMerge(
      () => getStore().getState().categoryBudgets as CategoryBudget[],
      (items) => getStore().setState({ categoryBudgets: items }),
      (r) => ({
        id: r.id as string,
        category: r.category as string,
        amountPaise: r.amount_paise as number ?? 0,
      }),
      "category_budgets"
    ),
    getLocalItems: () => getStore().getState().categoryBudgets as CategoryBudget[],
    toRows(userId, items) {
      return (items as CategoryBudget[]).map((c) => ({
        id: c.id, user_id: userId, category: c.category, amount_paise: c.amountPaise,
      }));
    },
  },
];

export { TABLE_MAP as _internal };
