/**
 * Equity sync hook — pushes/pulls holdings, goals and snapshots to/from Supabase
 * with offline seed data and bidirectional queue integration.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../services/supabaseClient";
import { useAuth } from "../../../services/AuthProvider";
import { enqueue, processSyncQueue } from "../../../services/syncQueue";
import { hasPendingForEntity, unionPeekPendingInto } from "../../../services/pendingRegistry";
import { useInvestmentsStore, Holding, InvestmentGoal, Loan, FixedDeposit, MF_SIP_DAY } from "../store";
import { listsEqual, reuseLocalRefs, waitForHydration } from "../../../services/reconcileList";

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

/** Never let null/NaN/string junk from the cloud become a NaN holding value. */
function toFinite(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

let _hasEquitySeeded = false;

export function useEquitySync() {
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
    doFullSync(user.id);
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    _hasEquitySeeded = true;
    setState({ loading: true, error: null, lastSyncAt: null });
    await doPull(user.id);
    setState({ loading: false, error: null, lastSyncAt: new Date() });
  }, [user]);

  return { ...state, pullFromCloud };
}

export async function syncEquityNow(userId: string): Promise<SyncState> {
  _hasEquitySeeded = true;
  const state: SyncState = { loading: true, error: null, lastSyncAt: null };
  await doPull(userId);
  state.loading = false;
  state.lastSyncAt = new Date();
  return state;
}

async function doFullSync(userId: string) {
  _hasEquitySeeded = true;
  await doPull(userId);
}

async function flushQueueForce() {
  try {
    const { processSyncQueue } = require("../../../services/syncQueue");
    await processSyncQueue(true);
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[useEquitySync] suppressed error', _e); }
}

async function doPull(userId: string) {
  // Flush local changes to the cloud FIRST so the pull cannot resurrect stale
  // cloud data over edits the user just made.
  await flushQueueForce();

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useEquitySync] suppressed error', _e); }

  const store = useInvestmentsStore;
  await waitForHydration(store);

  // Fetch every table in parallel, then apply the merges below back-to-back
  // in one synchronous pass. The old sequential awaits repainted the Wealth
  // screen section by section (visible flicker) and summed all round-trips.
  const [holdingsRes, goalsRes, snapRes, realizedRes, planRes, loansRes, fdsRes] =
    await Promise.all([
      supabase.from("holdings").select("*").eq("user_id", userId),
      supabase.from("investment_goals").select("*").eq("user_id", userId),
      supabase
        .from("portfolio_snapshots")
        .select("*")
        .eq("user_id", userId)
        .order("date", { ascending: true }),
      supabase
        .from("realized_trades")
        .select("*")
        .eq("user_id", userId)
        .order("sell_date", { ascending: true }),
      supabase.from("portfolio_action_plans").select("content").eq("user_id", userId).single(),
      supabase.from("loans").select("*").eq("user_id", userId),
      supabase.from("fixed_deposits").select("*").eq("user_id", userId),
    ]);
  const { data: holdingsData, error: holdingsErr } = holdingsRes;
  const { data: goalsData, error: goalsErr } = goalsRes;
  const { data: snapData, error: snapErr } = snapRes;
  const { data: realizedData, error: realizedErr } = realizedRes;
  const { data: planData, error: planErr } = planRes;
  const { data: loansData, error: loansErr } = loansRes;
  const { data: fdsData, error: fdsErr } = fdsRes;

  // --- HOLDINGS --- (fetched in parallel above)

  if (!holdingsErr && holdingsData && holdingsData.length > 0) {
    const merged: Holding[] = (holdingsData as Array<Record<string, unknown>>)
      .filter((r) => !pendingIds.has(`holdings|${r.id}`))
      .map((r) => ({
      id: r.id as string,
      symbol: r.symbol as string,
      name: (r.fund_name as string) ?? (r.symbol as string),
      type: (r.type as Holding["type"]) ?? "equity",
      quantity: toFinite(r.quantity),
      avgPrice: toFinite(r.avg_buy_price),
      currentPrice: toFinite(r.current_price),
      prevClose: toFinite(r.prev_close) > 0 ? toFinite(r.prev_close) : undefined,
      source: (r.source as Holding["source"]) ?? "manual",
      folio: (r.folio_number as string) ?? undefined,
      amc: (r.amc as string) ?? undefined,
      schemeCode: (r.scheme_code as string) ?? undefined,
      isin: (r.isin as string) ?? undefined,
      sipAmount: (r.sip_amount as number) ?? undefined,
      // Every mutual fund here is a SIP due on the 1st — default the day
      // when the row does not carry one.
      sipDay: ((r.sip_day as number) ?? undefined) ?? ((r.type as string) === 'mf' ? MF_SIP_DAY : undefined),
      allocation: (r.allocation_category as string) ?? undefined,
      lastSyncedAt: (r.last_synced_at as string) ?? null,
      updatedAt: (r.updated_at as string) ?? null,
    }));
    // Rows with pending local ops keep their (newer) local state instead of
    // being replaced by the cloud's stale copy.
    const localProtected = store.getState().holdings.filter((h) => pendingIds.has(`holdings|${h.id}`));
    // Reuse local refs for unchanged rows and skip the write entirely when
    // the cloud copy matches local — replacing every object on each fetch
    // repainted the whole Wealth screen (flicker during sync).
    const mergedHoldings = reuseLocalRefs(store.getState().holdings, [...merged, ...localProtected]);
    if (mergedHoldings !== store.getState().holdings) {
      store.setState({ holdings: mergedHoldings });
    }
  } else if (holdingsData && holdingsData.length === 0) {
    await seedHoldings(userId);
  }

  // Push only holdings missing in cloud (brand-new offline holdings)
  const cloudHoldingIds = new Set((holdingsData ?? []).map((r: any) => r.id as string));
  const localOnlyHoldings = store.getState().holdings.filter((h) => !cloudHoldingIds.has(h.id));
  if (localOnlyHoldings.length > 0) {
    const rows = localOnlyHoldings.map((h) => ({
      id: h.id, user_id: userId, symbol: h.symbol,
      fund_name: h.name, type: h.type, quantity: h.quantity,
      avg_buy_price: h.avgPrice, current_price: h.currentPrice,
      prev_close: h.prevClose ?? null,
      current_value: h.quantity * h.currentPrice, source: h.source,
      updated_at: new Date().toISOString(),
      folio_number: h.folio || null,
      amc: h.amc || null,
      scheme_code: h.schemeCode || null,
      isin: h.isin || null,
      sip_amount: h.sipAmount || null,
      sip_day: h.sipDay || null,
      allocation_category: h.allocation || null,
    }));
    supabase.from("holdings").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[EquitySync] pushMissing holdings:', error.message);
    });
  }

  // --- INVESTMENT GOALS ---

  if (!goalsErr && goalsData && goalsData.length > 0) {
    const goals: InvestmentGoal[] = (goalsData as Array<Record<string, unknown>>)
      .filter((r) => !pendingIds.has(`investment_goals|${r.id}`))
      .map((r) => ({
        id: r.id as string,
        name: r.goal_name as string,
        target: (r.target_amount as number) ?? 0,
        current: (r.current_progress as number) ?? 0,
        dueDate: (r.target_date as string) ?? "",
        priority: (r.priority as InvestmentGoal["priority"]) ?? "medium",
        type: (r.goal_type as InvestmentGoal["type"]) ?? undefined,
      }));
    // Rows with pending local ops keep their (newer) local state.
    const localProtected = store.getState().goals.filter((g) => pendingIds.has(`investment_goals|${g.id}`));
    const mergedGoals = reuseLocalRefs(store.getState().goals, [...goals, ...localProtected]);
    if (mergedGoals !== store.getState().goals) {
      store.setState({ goals: mergedGoals });
    }
  } else if (_hasEquitySeeded && goalsData && goalsData.length === 0) {
    if (store.getState().goals.length > 0) store.setState({ goals: [] });
  }

  // Push only goals missing in cloud
  const cloudGoalIds = new Set((goalsData ?? []).map((r: any) => r.id as string));
  const localOnlyGoals = store.getState().goals.filter((g) => !cloudGoalIds.has(g.id));
  if (localOnlyGoals.length > 0) {
    const rows = localOnlyGoals.map((g) => ({
      id: g.id, user_id: userId, goal_name: g.name,
      target_amount: g.target, current_progress: g.current,
      target_date: g.dueDate, priority: g.priority,
      goal_type: g.type ?? null,
      updated_at: new Date().toISOString(),
    }));
    supabase.from("investment_goals").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[EquitySync] pushMissing goals:', error.message);
    });
  }

  // --- PORTFOLIO SNAPSHOTS ---

  // Replace whenever the query succeeded (including an authoritative
  // empty result) — the old length>0 guard kept stale rows forever after
  // a delete-all. Errors still leave local state untouched.
  if (!snapErr && snapData) {
    const mapped = (snapData as Array<Record<string, unknown>>).map((r) => ({
      date: r.date as string,
      totalValue: (r.total_value as number) ?? 0,
      dayChange: (r.day_change as number) ?? 0,
      dayChangePct: (r.day_change_pct as number) ?? 0,
      allocation: (r.allocation_json as Record<string, number>) ?? {},
    }));
    if (!listsEqual(mapped, store.getState().snapshots)) {
      store.setState({ snapshots: mapped });
    }
  }

  // --- REALIZED TRADES (closed lots; Trendlyne import, read-only here) ---
  // Holdings/unrealized are untouched by this — realized P&L is a separate
  // dataset. Replace on any successful query (empty clears stale imports);
  // errors leave the persisted copy untouched.
  // (realized_trades fetched in parallel above)

  if (!realizedErr && realizedData) {
    const mapped = (realizedData as Array<Record<string, unknown>>).map((r) => ({
      id: r.id as string,
      stock: (r.stock as string) ?? "",
      account: (r.account as string) ?? null,
      buyDate: r.buy_date as string,
      buyPricePaise: toFinite(r.buy_price_paise),
      quantity: toFinite(r.quantity),
      costPaise: toFinite(r.cost_paise),
      sellDate: r.sell_date as string,
      sellPricePaise: toFinite(r.sell_price_paise),
      profitPaise: toFinite(r.profit_paise),
      cagrPct: r.cagr_pct === null || r.cagr_pct === undefined ? null : toFinite(r.cagr_pct),
      source: (r.source as string) ?? "trendlyne",
    }));
    if (!listsEqual(mapped, store.getState().realizedTrades)) {
      store.setState({ realizedTrades: mapped });
    }
  }

  // --- PORTFOLIO ACTION PLAN ---

  // Action plan is a single settings row: a present row (even with null
  // content after a web clear) is authoritative when forced/refreshed —
  // unless a local plan edit is still queued (merge-time registry check;
  // the pre-fetch pending snapshot can't see edits made during the fetch).
  if (!planErr && planData && typeof planData.content === 'string' && planData.content !== store.getState().portfolioActionPlan
    && !hasPendingForEntity("portfolio_action_plans")) {
    store.setState({ portfolioActionPlan: planData.content as string });
  }

  // --- LOANS ---

  // Merge-time pending re-check: union edits registered during the fetch
  // (the pre-fetch snapshot above can't see them).
  unionPeekPendingInto(pendingIds);

  if (!loansErr && loansData) {
    const mapped: Loan[] = (loansData as Array<Record<string, unknown>>)
      .filter((r) => !pendingIds.has(`loans|${r.id}`))
      .map((r) => ({
      id: r.id as string,
      name: (r.name as string) ?? "",
      amount: Number(r.amount) || 0,
    }));
    // Rows with pending local ops keep their (newer) local state.
    const localProtected = store.getState().loans.filter((l) => pendingIds.has(`loans|${l.id}`));
    const mergedLoans = reuseLocalRefs(store.getState().loans, [...mapped, ...localProtected]);
    if (mergedLoans !== store.getState().loans) {
      store.setState({ loans: mergedLoans });
    }

    // Push loans missing in cloud (brand-new offline loans)
    const cloudLoanIds = new Set(loansData.map((r: any) => r.id as string));
    const localOnlyLoans = store.getState().loans.filter((l) => !cloudLoanIds.has(l.id));
    if (localOnlyLoans.length > 0) {
      const rows = localOnlyLoans.map((l) => ({
        id: l.id, user_id: userId, name: l.name, amount: l.amount,
        updated_at: new Date().toISOString(),
      }));
      supabase.from("loans").upsert(rows, { onConflict: "id" }).then(({ error }) => {
        if (error) console.warn('[EquitySync] pushMissing loans:', error.message);
      });
    }
  }

  // --- FIXED DEPOSITS ---

  if (!fdsErr && fdsData) {
    const mappedFDs: FixedDeposit[] = (fdsData as Array<Record<string, unknown>>)
      .filter((r) => !pendingIds.has(`fixed_deposits|${r.id}`))
      .map((r) => ({
      id: r.id as string,
      name: (r.name as string) ?? "",
      amount: Number(r.amount) || 0,
    }));
    // Rows with pending local ops keep their (newer) local state.
    const localProtectedFDs = store.getState().fds.filter((f) => pendingIds.has(`fixed_deposits|${f.id}`));
    const mergedFDs = reuseLocalRefs(store.getState().fds, [...mappedFDs, ...localProtectedFDs]);
    if (mergedFDs !== store.getState().fds) {
      store.setState({ fds: mergedFDs });
    }

    // Push FDs missing in cloud (brand-new offline FDs)
    const cloudFDIds = new Set(fdsData.map((r: any) => r.id as string));
    const localOnlyFDs = store.getState().fds.filter((f) => !cloudFDIds.has(f.id));
    if (localOnlyFDs.length > 0) {
      const rows = localOnlyFDs.map((f) => ({
        id: f.id, user_id: userId, name: f.name, amount: f.amount,
        updated_at: new Date().toISOString(),
      }));
      supabase.from("fixed_deposits").upsert(rows, { onConflict: "id" }).then(({ error }) => {
        if (error) console.warn('[EquitySync] pushMissing fds:', error.message);
      });
    }
  }

  const prevEquitySync = store.getState().lastEquitySyncedAt;
  if (!prevEquitySync || Date.now() - new Date(prevEquitySync).getTime() > 60000) {
    store.getState().setLastEquitySyncedAt(new Date().toISOString());
  }
}

async function seedHoldings(userId: string) {
  const items = useInvestmentsStore.getState().holdings;
  if (items.length === 0) return;
  const rows = items.map((h) => ({
    id: h.id, user_id: userId, symbol: h.symbol,
    fund_name: h.name, type: h.type, quantity: h.quantity,
    avg_buy_price: h.avgPrice, current_price: h.currentPrice,
    prev_close: h.prevClose ?? null,
    current_value: h.quantity * h.currentPrice, source: h.source,
    updated_at: new Date().toISOString(),
    folio_number: h.folio || null,
    amc: h.amc || null,
    scheme_code: h.schemeCode || null,
    isin: h.isin || null,
    sip_amount: h.sipAmount || null,
    sip_day: h.sipDay || null,
    allocation_category: h.allocation || null,
  }));
  supabase.from("holdings").upsert(rows, { onConflict: "user_id,symbol" }).then(({ error }) => {
    if (error) console.warn('[EquitySync] seed holdings:', error.message);
  });
}

export function queueHoldingSync(
  userId: string,
  action: "create" | "update" | "delete",
  holding: Partial<Holding> & { id: string }
) {
  const data: Record<string, unknown> = { id: holding.id, user_id: userId };
  if (holding.symbol !== undefined) data.symbol = holding.symbol;
  if (holding.name !== undefined) data.fund_name = holding.name;
  if (holding.type !== undefined) data.type = holding.type;
  if (holding.quantity !== undefined) data.quantity = holding.quantity;
  if (holding.avgPrice !== undefined) data.avg_buy_price = holding.avgPrice;
  if (holding.currentPrice !== undefined) {
    data.current_price = holding.currentPrice;
    data.current_value = (holding.quantity ?? 0) * holding.currentPrice;
  }
  if (holding.source !== undefined) data.source = holding.source;
  if (holding.folio !== undefined) data.folio_number = holding.folio || null;
  if (holding.amc !== undefined) data.amc = holding.amc || null;
  if (holding.schemeCode !== undefined) data.scheme_code = holding.schemeCode || null;
  if (holding.isin !== undefined) data.isin = holding.isin || null;
  if (holding.sipAmount !== undefined) data.sip_amount = holding.sipAmount || null;
  if (holding.sipDay !== undefined) data.sip_day = holding.sipDay || null;
  if (holding.allocation !== undefined) data.allocation_category = holding.allocation || null;
  data.updated_at = new Date().toISOString();
  enqueue("holdings", action, data).catch((e: Error) =>
    console.warn('[EquitySync] queueHoldingSync failed:', e)
  );
}

export function queueGoalSync(
  userId: string,
  action: "create" | "update" | "delete",
  goal: Partial<InvestmentGoal> & { id: string }
) {
  const data: Record<string, unknown> = { id: goal.id, user_id: userId };
  if (goal.name !== undefined) data.goal_name = goal.name;
  if (goal.target !== undefined) data.target_amount = goal.target;
  if (goal.current !== undefined) data.current_progress = goal.current;
  if (goal.dueDate !== undefined) data.target_date = goal.dueDate;
  if (goal.priority !== undefined) data.priority = goal.priority;
  if (goal.type !== undefined) data.goal_type = goal.type;
  data.updated_at = new Date().toISOString();
  enqueue("investment_goals", action, data).catch((e: Error) =>
    console.warn('[EquitySync] queueGoalSync failed:', e)
  );
}

export async function syncActionPlan(userId: string, content: string) {
  // Via the offline queue (was a direct upsert): the queue path registers
  // the entity as pending synchronously, so a pull landing between the
  // local edit and the network write can no longer overwrite the plan
  // with the stale cloud copy — and offline edits retry instead of
  // vanishing. user_id is injected by the queue from the session.
  void userId;
  await enqueue("portfolio_action_plans", "create", {
    content,
    updated_at: new Date().toISOString(),
  });
  await processSyncQueue().catch(() => {});
}

export async function deleteCloudSnapshot(userId: string, date: string) {
  await supabase
    .from("portfolio_snapshots")
    .delete()
    .eq("user_id", userId)
    .eq("date", date);
}
