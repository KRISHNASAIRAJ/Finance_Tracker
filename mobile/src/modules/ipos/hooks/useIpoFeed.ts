/**
 * useIpoFeed / useIpoMarket — refresh the cached IPO calendar and its live
 * GMP / subscription figures when they are stale.
 *
 * The calendar updates once a day, so a 12 h cache is plenty. GMP and
 * subscription move during the bidding day, so they get a 60 s TTL and are
 * re-read every time the IPO tab opens. Concurrent callers (app start,
 * dashboard card, list screen) share one in-flight request each.
 */

import { useCallback, useEffect, useState } from 'react';
import { fetchIpos, type Ipo } from '../../../services/ipoFeed';
import { fetchIpoMarket } from '../../../services/ipoMarket';
import { useIpoStore } from '../store';

const REFRESH_MS = 12 * 3600000;
const MARKET_REFRESH_MS = 60 * 1000;

let inFlight: Promise<boolean> | null = null;
let marketInFlight: Promise<boolean> | null = null;

/**
 * Fetch the calendar if stale (or forced). Returns true when new data landed.
 * Also re-arms the IPO reminders, since the feed's dates are their source.
 */
export async function loadIpos(force = false): Promise<boolean> {
  const state = useIpoStore.getState();
  if (!force && state.feedFetchedAt && Date.now() - state.feedFetchedAt < REFRESH_MS) return false;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const list = await fetchIpos();
      useIpoStore.getState().setFeed(list, Date.now());
      try {
        const { refreshIpoReminders } = require('../../../services/notificationService');
        await refreshIpoReminders();
      } catch (_e) { __DEV__ && console.warn('[useIpoFeed] IPO reminders failed', _e); }
      return true;
    } catch {
      // Keep the cached list; the screen shows the last-updated date.
      return false;
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/**
 * Fetch GMP / subscription for the current calendar if the cache is older
 * than a minute (or forced). Failures keep the previous figures.
 */
export async function loadIpoMarket(feed: Ipo[], force = false): Promise<boolean> {
  if (feed.length === 0) return false;
  const state = useIpoStore.getState();
  if (!force && state.marketFetchedAt && Date.now() - state.marketFetchedAt < MARKET_REFRESH_MS) {
    return false;
  }
  if (marketInFlight) return marketInFlight;

  marketInFlight = (async () => {
    try {
      const market = await fetchIpoMarket(feed);
      useIpoStore.getState().setMarket(market, Date.now());
      return true;
    } catch {
      return false;
    } finally {
      marketInFlight = null;
    }
  })();
  return marketInFlight;
}

export function useIpoFeed() {
  const feed = useIpoStore((s) => s.feed);
  const fetchedAt = useIpoStore((s) => s.feedFetchedAt);
  const market = useIpoStore((s) => s.market);
  const marketFetchedAt = useIpoStore((s) => s.marketFetchedAt);
  const [refreshing, setRefreshing] = useState(false);
  const [marketRefreshing, setMarketRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (force = false) => {
    setRefreshing(true);
    const before = useIpoStore.getState().feedFetchedAt;
    const ok = await loadIpos(force);
    const after = useIpoStore.getState().feedFetchedAt;
    // Only surface an error when nothing (not even a cache) is available.
    setError(!ok && after === before && useIpoStore.getState().feed.length === 0
      ? 'Could not load the IPO calendar'
      : null);
    setRefreshing(false);
  }, []);

  const refreshMarket = useCallback(async (force = false) => {
    setMarketRefreshing(true);
    await loadIpoMarket(useIpoStore.getState().feed, force);
    setMarketRefreshing(false);
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Also runs when a fresh calendar lands, so new issues get their GMP.
  useEffect(() => {
    if (feed.length > 0) loadIpoMarket(feed).catch(() => {});
  }, [feed]);

  return {
    feed,
    fetchedAt,
    market,
    marketFetchedAt,
    refreshing,
    marketRefreshing,
    error,
    refresh,
    refreshMarket,
  };
}
