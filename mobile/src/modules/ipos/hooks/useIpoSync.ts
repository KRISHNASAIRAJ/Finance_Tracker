/**
 * useIpoSync — pull the user's IPO decisions from Supabase on sign-in.
 *
 * Local-first: queued decisions win over the cloud copy, cloud rows fill the
 * rest, and anything local the cloud has never seen is pushed once.
 */

import { useEffect, useRef } from 'react';
import { supabase } from '../../../services/supabaseClient';
import { useAuth } from '../../../services/AuthProvider';
import { decisionRow, useIpoStore, type IpoDecision, type IpoDecisionStatus } from '../store';
import { stableEqual, waitForHydration } from '../../../services/reconcileList';

const STATUSES: IpoDecisionStatus[] = ['applied', 'not_interested', 'allotted', 'not_allotted'];

function toDecision(r: Record<string, unknown>): IpoDecision | null {
  const ipoId = String(r.ipo_id ?? '');
  const id = String(r.id ?? '');
  const status = r.status as IpoDecisionStatus;
  if (!ipoId || !id || !STATUSES.includes(status)) return null;
  return {
    id,
    ipoId,
    name: String(r.ipo_name ?? ''),
    status,
    appliedAt: (r.applied_at as string) ?? null,
    openDate: (r.open_date as string) ?? null,
    closeDate: (r.close_date as string) ?? null,
    allotmentDate: (r.allotment_date as string) ?? null,
    priceBand: String(r.price_band ?? ''),
    lotSize: r.lot_size === null || r.lot_size === undefined ? null : Number(r.lot_size),
    minInvestmentPaise:
      r.min_investment_paise === null || r.min_investment_paise === undefined
        ? null
        : Number(r.min_investment_paise),
    updatedAt: String(r.updated_at ?? ''),
  };
}

export async function pullIpoDecisions(userId: string): Promise<void> {
  await waitForHydration(useIpoStore);
  const { processSyncQueue, getPendingEntityIds, enqueue } = require('../../../services/syncQueue');
  await processSyncQueue(true).catch(() => {});
  let pending = new Set<string>();
  try {
    pending = await getPendingEntityIds();
  } catch (_e) { __DEV__ && console.warn('[useIpoSync] pending ids unavailable', _e); }

  const { data, error } = await supabase.from('ipo_decisions').select('*').eq('user_id', userId);
  if (error || !data) return;

  const cloud: Record<string, IpoDecision> = {};
  for (const row of data as Array<Record<string, unknown>>) {
    if (pending.has(`ipo_decisions|${row.id}`)) continue;
    const decision = toDecision(row);
    if (decision) cloud[decision.ipoId] = decision;
  }

  const local = useIpoStore.getState().decisions;
  // Cloud-wins: locals missing from the cloud were removed on web and
  // drop — unless their op is still pending locally.
  const merged = { ...cloud };
  for (const [ipoId, d] of Object.entries(local)) {
    if (pending.has(`ipo_decisions|${d.id}`)) merged[ipoId] = d;
  }
  // Keep local refs for unchanged decisions and skip the write when the
  // merged record is identical — no repaint for a no-change fetch.
  for (const [ipoId, d] of Object.entries(merged)) {
    const l = local[ipoId];
    if (l && stableEqual(l, d)) merged[ipoId] = l;
  }
  const ipoUnchanged = Object.keys(merged).length === Object.keys(local).length
    && Object.entries(merged).every(([ipoId, d]) => local[ipoId] === d);
  if (!ipoUnchanged) {
    useIpoStore.setState({ decisions: merged });
  }

  // Rescue-enqueue only pending locals the cloud has never seen.
  for (const d of Object.values(local)) {
    if (cloud[d.ipoId] || !pending.has(`ipo_decisions|${d.id}`)) continue;
    await enqueue('ipo_decisions', 'create', decisionRow(d, userId));
  }
  processSyncQueue().catch(() => {});
}

export function useIpoSync() {
  const { user } = useAuth();
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;
    synced.current = true;
    pullIpoDecisions(user.id).catch((e) => {
      if (__DEV__) console.warn('[useIpoSync] pull failed', e);
    });
  }, [user]);
}
