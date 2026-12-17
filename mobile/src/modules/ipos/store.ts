/**
 * IPO tracker store — the cached mainboard calendar plus the user's decisions.
 *
 * Decisions are local-first (persisted here) and pushed through the central
 * sync queue; the calendar is a cache of the public feed so the screen keeps
 * working offline. Every decision change re-arms the IPO reminders.
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Ipo } from '../../services/ipoFeed';
import type { IpoMarket } from '../../services/ipoMarket';

export type IpoDecisionStatus = 'applied' | 'not_interested' | 'allotted' | 'not_allotted';

export interface IpoDecision {
  /** Cloud row id (uuid-ish, generated locally). */
  id: string;
  ipoId: string;
  name: string;
  status: IpoDecisionStatus;
  appliedAt: string | null;
  /** Snapshot of the feed at decision time (for history / offline display). */
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  priceBand: string;
  lotSize: number | null;
  minInvestmentPaise: number | null;
  updatedAt: string;
}

interface IpoState {
  feed: Ipo[];
  feedFetchedAt: number | null;
  /** Live GMP / subscription, keyed by feed ipo id (short-lived cache). */
  market: Record<string, IpoMarket>;
  marketFetchedAt: number | null;
  /** Keyed by feed ipo id. */
  decisions: Record<string, IpoDecision>;
  setFeed: (feed: Ipo[], fetchedAt: number) => void;
  setMarket: (market: Record<string, IpoMarket>, fetchedAt: number) => void;
  setDecision: (ipo: Ipo, status: IpoDecisionStatus, userId?: string | null) => void;
  clearDecision: (ipoId: string, userId?: string | null) => void;
}

function flush() {
  const t = setTimeout(() => {
    try {
      const { processSyncQueue } = require('../../services/syncQueue');
      processSyncQueue().catch((_e: Error) => {});
    } catch (_e) { /* no-op */ __DEV__ && console.warn('[ipoStore] suppressed error', _e); }
  }, 300);
  if (typeof t === 'object' && t && typeof (t as any).unref === 'function') {
    (t as any).unref();
  }
}

async function enq(entity: string, action: string, data: Record<string, unknown>) {
  try {
    const { enqueue } = require('../../services/syncQueue');
    await enqueue(entity, action as 'create' | 'update' | 'delete', data);
    flush();
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[ipoStore] suppressed error', _e); }
}

function refreshReminders() {
  try {
    const { refreshIpoReminders } = require('../../services/notificationService');
    refreshIpoReminders().catch((_e: Error) => {});
  } catch (_e) { /* no-op */ __DEV__ && console.warn('[ipoStore] suppressed error', _e); }
}

function newDecisionId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Snake_case row for the ipo_decisions table. */
function decisionRow(d: IpoDecision, userId?: string | null): Record<string, unknown> {
  return {
    id: d.id,
    user_id: userId || null,
    ipo_id: d.ipoId,
    ipo_name: d.name,
    board: 'Mainboard',
    open_date: d.openDate,
    close_date: d.closeDate,
    allotment_date: d.allotmentDate,
    price_band: d.priceBand,
    lot_size: d.lotSize,
    min_investment_paise: d.minInvestmentPaise,
    status: d.status,
    lots: 1,
    applied_at: d.appliedAt,
    updated_at: d.updatedAt,
  };
}

export const useIpoStore = create<IpoState>()(
  persist(
    (set, get) => ({
      feed: [],
      feedFetchedAt: null,
      market: {},
      marketFetchedAt: null,
      decisions: {},

      setFeed: (feed, fetchedAt) => set({ feed, feedFetchedAt: fetchedAt }),

      setMarket: (market, fetchedAt) => {
        set({ market, marketFetchedAt: fetchedAt });
        // The 2:55 strategy nudge embeds the GMP / QIB figures, so re-arm the
        // IPO reminders with the fresh numbers whenever market data lands.
        refreshReminders();
      },

      setDecision: (ipo, status, userId) => {
        const existing = get().decisions[ipo.id];
        const now = new Date().toISOString();
        const decision: IpoDecision = {
          id: existing?.id ?? newDecisionId(),
          ipoId: ipo.id,
          name: ipo.name,
          status,
          appliedAt:
            status === 'applied' ? existing?.appliedAt ?? now : existing?.appliedAt ?? null,
          openDate: ipo.openDate,
          closeDate: ipo.closeDate,
          allotmentDate: ipo.allotmentDate,
          priceBand: ipo.priceBand,
          lotSize: ipo.lotSize,
          minInvestmentPaise: ipo.minInvestmentPaise,
          updatedAt: now,
        };
        set((s) => ({ decisions: { ...s.decisions, [ipo.id]: decision } }));
        enq('ipo_decisions', 'create', decisionRow(decision, userId));
        refreshReminders();
      },

      clearDecision: (ipoId, userId) => {
        const existing = get().decisions[ipoId];
        if (!existing) return;
        set((s) => {
          const next = { ...s.decisions };
          delete next[ipoId];
          return { decisions: next };
        });
        enq('ipo_decisions', 'delete', { id: existing.id, user_id: userId || null });
        refreshReminders();
      },
    }),
    {
      name: 'meridian-ipo-storage',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);

export { decisionRow };
