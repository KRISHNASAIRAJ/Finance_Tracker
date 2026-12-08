/**
 * useIpoFeed — refresh the cached IPO calendar when it is stale.
 *
 * The feed updates once a day, so a 12 h cache is plenty; pull-to-refresh
 * forces a fetch. Concurrent callers (app start, dashboard card, list screen)
 * share one in-flight request.
 */

import { useCallback, useEffect, useState } from 'react';
import { fetchIpos } from '../../../services/ipoFeed';
import { useIpoStore } from '../store';

const REFRESH_MS = 12 * 3600000;

let inFlight: Promise<boolean> | null = null;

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

export function useIpoFeed() {
  const feed = useIpoStore((s) => s.feed);
  const fetchedAt = useIpoStore((s) => s.feedFetchedAt);
  const [refreshing, setRefreshing] = useState(false);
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

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return { feed, fetchedAt, refreshing, error, refresh };
}
