/**
 * useWeather — one shared weather state for the app.
 *
 * Cached-first (instant paint), then a fresh reading on mount, on every
 * foreground, and every 30 minutes (the service itself reuses a reading for
 * 30 minutes, so this is cheap). Every successful fetch re-pushes the widget
 * so its GPS fix + temperature are never left behind.
 *
 * The hook never throws — failures are exposed as `failure` so the UI can
 * offer "Enable location" / "Choose city" instead of showing a fake number.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import {
  canAskLocationAgain,
  ensureLocationPermission,
  fetchWeatherForCity,
  getCachedWeather,
  getLastWeatherFailure,
  getWeather,
  openAppSettings,
  setManualCity,
  subscribeToPositionChanges,
  type WeatherFailure,
  type WeatherNow,
} from '../services/weather';
import { pushSleepWidget } from '../services/sleepWidget';

// Matches the service freshness window, so each tick actually refetches
// instead of re-serving the cached reading.
const CHECK_EVERY_MS = 15 * 60 * 1000;

export interface WeatherViewController {
  weather: WeatherNow | null;
  failure: WeatherFailure | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  grantLocation: () => Promise<void>;
  useCity: (city: string) => Promise<boolean>;
}

export function useWeather(): WeatherViewController {
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const [failure, setFailure] = useState<WeatherFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  // Sequence + freshness guards: mount/foreground/interval loads can overlap
  // (a slow GPS fix vs a fast cache hit), and a slower, older response must
  // never overwrite a fresher reading already on screen.
  const loadSeq = useRef(0);
  const latestFetchedAt = useRef(0);
  // Last coordinates the on-screen reading belongs to — the position watch
  // compares against this so weather follows the user to a new area.
  const latestCoords = useRef<{ lat: number; lon: number } | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async (force: boolean) => {
    if (force) setRefreshing(true);
    const seq = ++loadSeq.current;
    try {
      const reading = await getWeather(force);
      if (!mounted.current) return;
      if (reading) {
        if (reading.fetchedAt >= latestFetchedAt.current) {
          latestFetchedAt.current = reading.fetchedAt;
          latestCoords.current = { lat: reading.lat, lon: reading.lon };
          setWeather(reading);
        }
      } else if (seq === loadSeq.current) {
        latestFetchedAt.current = 0;
        setWeather(null);
      }
      if (seq === loadSeq.current) setFailure(getLastWeatherFailure());
      // Refresh the widget on EVERY load, not just when weather succeeds.
      // The sleep stage bars come from the motion timeline, so a failed /
      // pending weather fetch must never leave the widget's DEEP / LIGHT
      // lanes empty with stale data.
      pushSleepWidget().catch(() => {});
    } catch {
      if (mounted.current) setFailure(getLastWeatherFailure() || 'no-data');
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    // Prime with the last cached reading so the avatar never flashes the
    // placeholder while the fresh fetch is in flight.
    getCachedWeather()
      .then((cached) => {
        if (mounted.current && cached && cached.fetchedAt >= latestFetchedAt.current) {
          latestFetchedAt.current = cached.fetchedAt;
          latestCoords.current = { lat: cached.lat, lon: cached.lon };
          setWeather(cached);
        }
      })
      .catch(() => {});
    load(false);
    const timer = setInterval(() => load(false), CHECK_EVERY_MS);
    const onAppState = (next: AppStateStatus) => {
      if (next === 'active') load(true);
    };
    const subscription = AppState.addEventListener('change', onAppState);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [load]);

  // While the app is in use, follow the device position: when it moves to a
  // different area (~3 km+), refetch the weather for the new place instead of
  // showing the opening location's reading for the whole session.
  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    subscribeToPositionChanges((lat, lon) => {
      const current = latestCoords.current;
      if (current && Math.abs(current.lat - lat) < 0.03 && Math.abs(current.lon - lon) < 0.03) {
        return;
      }
      latestCoords.current = { lat, lon };
      load(true);
    })
      .then((stop) => {
        if (cancelled) stop?.();
        else unsubscribe = stop;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [load]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  const grantLocation = useCallback(async () => {
    const granted = await ensureLocationPermission();
    if (granted) {
      await load(true);
      return;
    }
    if (mounted.current) setFailure('permission-denied');
    // Android will never show the prompt again after a "never ask again"
    // denial — re-requesting loops silently and the weather never updates.
    // Take the user to Settings instead, where the permission can be granted.
    if (!(await canAskLocationAgain())) {
      await openAppSettings();
    }
  }, [load]);

  const useCity = useCallback(async (city: string) => {
    if (!city.trim()) return false;
    const reading = await fetchWeatherForCity(city);
    if (!reading) {
      if (mounted.current) setFailure(getLastWeatherFailure() || 'no-city');
      return false;
    }
    await setManualCity(city);
    if (mounted.current) {
      latestFetchedAt.current = reading.fetchedAt;
      latestCoords.current = { lat: reading.lat, lon: reading.lon };
      setWeather(reading);
      setFailure(null);
    }
    pushSleepWidget().catch(() => {});
    return true;
  }, []);

  return { weather, failure, loading, refreshing, refresh, grantLocation, useCity };
}

export default useWeather;
