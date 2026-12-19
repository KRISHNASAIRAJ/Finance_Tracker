/**
 * weather — the live weather from Open-Meteo (free, no API key, no signup).
 *
 * The location comes from the phone's GPS (expo-location). The coordinates
 * are rounded to 2 decimals (~1 km) — good enough for a forecast and it keeps
 * the exact position private. If the location permission is denied or the
 * device has location services off, the app falls back to a manually picked
 * city (Open-Meteo geocoding) and then to the last cached reading.
 *
 * IMPORTANT: failures are explicit (see `WeatherFailure` + `getLastWeatherFailure`)
 * instead of being silently swallowed. The home-screen avatar shows the reason
 * and offers "Enable location" / "Choose city", so a missing reading is always
 * recoverable by the user instead of looking like a stuck placeholder.
 *
 * Degrades gracefully: on iOS / Expo Go (no native module) every call returns
 * the cached value or null — never throws.
 */
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

function warnSuppressed(e: unknown): void {
  if (__DEV__) console.warn('[weather] suppressed error', e);
}

/**
 * expo-location v19 exposes ONLY top-level named exports — there is no
 * `Location` namespace object. `const { Location } = require('expo-location')`
 * is `undefined`, so every call threw inside its try/catch and the OS
 * permission prompt could never appear ("Meridian never asks for location").
 * Import the namespace as `* as Location` instead.
 */
function getLocationModule() {
  return require('expo-location');
}

type LocationModule = typeof import('expo-location');

export type WeatherIcon = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm';

export interface WeatherNow {
  /** The current temperature in °C. */
  tempC: number;
  /** The "feels like" temperature in °C. */
  feelsLikeC: number;
  /** The relative humidity in %. */
  humidity: number;
  /** "Partly cloudy" — the human readable condition. */
  condition: string;
  /** The icon that matches the condition. */
  icon: WeatherIcon;
  /** Day or night at the location. */
  isDay: boolean;
  /** The daily low in °C. */
  minC: number;
  /** The daily high in °C. */
  maxC: number;
  /** The chance of precipitation in %. */
  precipChance: number;
  /** The rounded latitude. */
  lat: number;
  /** The rounded longitude. */
  lon: number;
  /** A short place name ("Bengaluru") — empty when unknown. */
  placeName: string;
  /** When this reading was fetched (epoch ms). */
  fetchedAt: number;
}

/** Why the last attempt did not produce a fresh reading. */
export type WeatherFailure =
  | 'permission-denied'
  | 'location-off'
  | 'no-location'
  | 'network-error'
  | 'no-city'
  | 'no-data';

const CACHE_KEY = 'meridian_weather_cache';
const CITY_KEY = 'meridian_weather_city';
const POSITION_KEY = 'meridian_weather_position';
/** A fresh reading is reused for 15 minutes (the hook re-checks on the same
 * cadence, so on-screen weather actually updates while the app is in use
 * instead of trailing an hour behind the provider). */
const FRESH_MS = 15 * 60 * 1000;
/** The cached reading is still shown as a fallback for a day. */
const STALE_MAX_MS = 24 * 60 * 60 * 1000;
/** A GPS fix is never awaited for longer than this (two attempts max). */
const LOCATION_TIMEOUT_MS = 6 * 1000;
/** A cached position (rounded to ~1 km) stays usable for a day: an indoor
 * GPS fix often times out, and yesterday's city-level fix beats no weather. */
const POSITION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** The network call never waits longer than this. */
const FORECAST_TIMEOUT_MS = 8 * 1000;

const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast';
const OPEN_METEO_GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';

/** Set on every `getWeather()` call; read by the UI to explain a failure. */
let lastFailure: WeatherFailure | null = null;

export function getLastWeatherFailure(): WeatherFailure | null {
  return lastFailure;
}

/** Clear the remembered failure (used after a successful manual refresh). */
export function clearWeatherFailure(): void {
  lastFailure = null;
}

/**
 * The WMO weather codes → a label and an icon.
 * https://open-meteo.com/en/docs
 */
export function weatherCodeToLabel(code: number): { label: string; icon: WeatherIcon } {
  const raw = Number(code);
  // An unknown reading is "cloudy", never "clear sky".
  if (!Number.isFinite(raw)) return { label: 'Cloudy', icon: 'cloud' };
  const c = Math.round(raw);
  // The WMO codes run from 0 to 99 — anything else is unknown.
  if (c < 0 || c > 99) return { label: 'Cloudy', icon: 'cloud' };
  if (c === 0) return { label: 'Clear sky', icon: 'sun' };
  if (c === 1) return { label: 'Mainly clear', icon: 'sun' };
  if (c === 2) return { label: 'Partly cloudy', icon: 'cloud' };
  if (c === 3) return { label: 'Overcast', icon: 'cloud' };
  if (c === 45 || c === 48) return { label: 'Fog', icon: 'cloud' };
  if (c >= 51 && c <= 57) return { label: 'Drizzle', icon: 'rain' };
  if (c >= 61 && c <= 67) return { label: 'Rain', icon: 'rain' };
  if (c >= 71 && c <= 77) return { label: 'Snow', icon: 'snow' };
  if (c >= 80 && c <= 82) return { label: 'Showers', icon: 'rain' };
  if (c === 85 || c === 86) return { label: 'Snow showers', icon: 'snow' };
  if (c >= 95) return { label: 'Thunderstorm', icon: 'storm' };
  return { label: 'Cloudy', icon: 'cloud' };
}

/** "28°" — the temperature the widgets and the home card show. */
export function formatTemp(tempC: number): string {
  if (!Number.isFinite(tempC)) return '—';
  return `${Math.round(tempC)}°`;
}

async function readCache(): Promise<WeatherNow | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherNow;
    if (!parsed || typeof parsed.tempC !== 'number' || !Number.isFinite(parsed.tempC)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeCache(weather: WeatherNow): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(weather));
  } catch (e) {
    /* best-effort */
    warnSuppressed(e);
  }
}

/** Drop the stored reading (used when the user changes city / wants a clean retry). */
export async function clearWeatherCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
  } catch (e) {
    /* best-effort */
    warnSuppressed(e);
  }
}

/**
 * The last reading — no GPS, no network. The widget paints with it right
 * away and the home card shows it while the fresh reading is fetched.
 */
export async function getCachedWeather(): Promise<WeatherNow | null> {
  return await readCache();
}

/** The manually picked city (the fallback when there is no GPS). */
export async function getManualCity(): Promise<string> {
  try {
    return (await AsyncStorage.getItem(CITY_KEY)) || '';
  } catch {
    return '';
  }
}

export async function setManualCity(city: string): Promise<void> {
  try {
    await AsyncStorage.setItem(CITY_KEY, city.trim());
  } catch (e) {
    /* best-effort */
    warnSuppressed(e);
  }
}

/**
 * Ask the OS for foreground location permission. Exported so the weather
 * sheet can call it from a real tap — the OS then always shows the prompt.
 */
export async function ensureLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
  try {
    const Location = getLocationModule() as LocationModule;
    const current = (await Location.getForegroundPermissionsAsync())?.status;
    if (current === 'granted') return true;
    const next = (await Location.requestForegroundPermissionsAsync())?.status;
    return next === 'granted';
  } catch {
    return false;
  }
}

/** Check-only counterpart of [ensureLocationPermission] (no prompt). */
export async function hasLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return false;
  try {
    const Location = getLocationModule() as LocationModule;
    const current = (await Location.getForegroundPermissionsAsync())?.status;
    return current === 'granted';
  } catch {
    return false;
  }
}

const FIRST_LAUNCH_ASK_KEY = 'meridian-location-first-ask-v1';

/**
 * Ask for location permission exactly once, on the first launch after
 * install/update — called from the app boot path AFTER the splash and the
 * notifications prompt have settled. (The lazy hook-only ask raced those
 * and often never visibly prompted: "Meridian never asks for location".)
 * The flag is set before asking so a denial is not re-asked every launch;
 * the weather UI still offers Enable-location / Settings afterwards.
 */
export async function requestLocationOnFirstLaunch(): Promise<boolean> {
  try {
    const asked = await AsyncStorage.getItem(FIRST_LAUNCH_ASK_KEY);
    if (asked) return false;
    await AsyncStorage.setItem(FIRST_LAUNCH_ASK_KEY, '1');
    const granted = await ensureLocationPermission();
    if (granted) {
      // Warm the cache now so Home and the widget paint with real weather.
      await getWeather(true);
    }
    return granted;
  } catch {
    return false;
  }
}

/** True when the OS-level location services are switched on (unknown → true). */
export async function locationServicesEnabled(): Promise<boolean> {
  try {
    const Location = getLocationModule() as LocationModule;
    const status = await Location.getProviderStatusAsync();
    if (status && typeof status.locationServicesEnabled === 'boolean') {
      return status.locationServicesEnabled;
    }
  } catch (e) {
    /* not available — do not block a GPS attempt */
    warnSuppressed(e);
  }
  return true;
}

/**
 * Whether the OS will show the permission prompt again. After a denial with
 * "never ask again", requestForegroundPermissionsAsync returns 'denied'
 * instantly with no UI — the only way forward is the system Settings screen.
 */
export async function canAskLocationAgain(): Promise<boolean> {
  try {
    const Location = getLocationModule() as LocationModule;
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm?.status === 'granted') return true;
    return perm?.canAskAgain !== false;
  } catch {
    return true;
  }
}

/** Open this app's system settings (for re-granting a permanently denied permission). */
export async function openAppSettings(): Promise<void> {
  try {
    await Linking.openSettings();
  } catch (e) {
    warnSuppressed(e);
  }
}

/**
 * While the app is in use (foreground only), report rounded coordinates when
 * the device position actually changes. The hook refetches the weather when
 * the position moves to a different area, so the reading follows the user
 * instead of staying pinned to the place the app was opened. Returns an
 * unsubscribe function, or null when watching is unavailable/unauthorized.
 */
export async function subscribeToPositionChanges(
  onPosition: (lat: number, lon: number) => void,
): Promise<(() => void) | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  try {
    const Location = getLocationModule() as LocationModule;
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm?.status !== 'granted') return null;
    if (typeof Location.watchPositionAsync !== 'function') return null;
    const sub = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: 1000,
        timeInterval: 5 * 60 * 1000,
      },
      (pos: PositionLike) => {
        const rounded = roundCoords(pos?.coords);
        if (rounded) onPosition(rounded.lat, rounded.lon);
      },
    );
    return () => {
      try {
        sub.remove();
      } catch (e) {
        warnSuppressed(e);
      }
    };
  } catch (e) {
    warnSuppressed(e);
    return null;
  }
}

/** A position (rounded to ~1 km) with the time it was taken. */
interface StoredPosition {
  lat: number;
  lon: number;
  at: number;
}

/** The shape of a position we care about (the expo-location object). */
type PositionLike =
  | { coords?: { latitude?: number; longitude?: number } | null }
  | null
  | undefined;

/** Round the coordinates to ~1 km — good enough for a forecast. */
function roundCoords(coords?: {
  latitude?: number;
  longitude?: number;
} | null): { lat: number; lon: number } | null {
  const lat = Number(coords?.latitude);
  const lon = Number(coords?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}

async function readPositionCache(): Promise<{ lat: number; lon: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(POSITION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPosition;
    if (!parsed || !Number.isFinite(parsed.lat) || !Number.isFinite(parsed.lon)) return null;
    if (Date.now() - Number(parsed.at) > POSITION_MAX_AGE_MS) return null;
    return { lat: parsed.lat, lon: parsed.lon };
  } catch {
    return null;
  }
}

async function writePositionCache(pos: { lat: number; lon: number }): Promise<void> {
  try {
    const stored: StoredPosition = { lat: pos.lat, lon: pos.lon, at: Date.now() };
    await AsyncStorage.setItem(POSITION_KEY, JSON.stringify(stored));
  } catch (e) {
    /* best-effort */
    warnSuppressed(e);
  }
}

/**
 * Resolve a promise, but never wait longer than `ms`.
 *
 * The weather must never hold the app up — a slow GPS or a slow network has
 * to fall back to the cached values instead.
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, ms);
    promise
      .then((value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      });
  });
}

/**
 * The GPS position (rounded to ~1 km), or null when it is not available.
 *
 * The order matters — the user must never wait minutes for the weather:
 *   1. the LAST KNOWN position (instant, no GPS lock needed)
 *   2. a fresh fix, but never longer than 10 s
 *   3. the position cached 30 minutes ago
 */
async function getGpsPosition(): Promise<{ lat: number; lon: number } | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  try {
    const Location = getLocationModule() as LocationModule;
    // 1. The last known position — instant.
    try {
      const last = await withTimeout<PositionLike>(
        Location.getLastKnownPositionAsync({
          maxAge: POSITION_MAX_AGE_MS,
          requiredAccuracy: 2000,
        }),
        3000
      );
      const rounded = roundCoords(last?.coords);
      if (rounded) {
        await writePositionCache(rounded);
        return rounded;
      }
    } catch (e) {
      /* no last known position */
      warnSuppressed(e);
    }

    // 2. A fresh fix — but never longer than 10 s. If the balanced fix times
    // out (common indoors), retry once at low accuracy: a coarse fix is
    // plenty for city-level weather and usually lands within seconds.
    const fresh = await withTimeout<PositionLike>(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      LOCATION_TIMEOUT_MS
    );
    const rounded = roundCoords(fresh?.coords);
    if (rounded) {
      await writePositionCache(rounded);
      return rounded;
    }
    const lowAccuracy = Location.Accuracy?.Low;
    if (lowAccuracy != null) {
      const coarse = await withTimeout<PositionLike>(
        Location.getCurrentPositionAsync({ accuracy: lowAccuracy }),
        LOCATION_TIMEOUT_MS
      );
      const coarseRounded = roundCoords(coarse?.coords);
      if (coarseRounded) {
        await writePositionCache(coarseRounded);
        return coarseRounded;
      }
    }

    // 3. The cached position.
    return await readPositionCache();
  } catch {
    return await readPositionCache();
  }
}

/**
 * The nearest place name for a GPS fix (reverse geocode, best-effort).
 * Returns '' when unavailable so the caller can decide whether showing the
 * previous location's name would be wrong.
 */
async function resolvePlaceName(lat: number, lon: number): Promise<string> {
  try {
    const Location = getLocationModule() as LocationModule;
    if (typeof Location.reverseGeocodeAsync !== 'function') return '';
    const results = await withTimeout<any[]>(
      Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }),
      4000
    );
    const first = results?.[0];
    const name = first?.city || first?.subregion || first?.region || first?.name || '';
    return typeof name === 'string' ? name : '';
  } catch {
    return '';
  }
}

/** Look the coordinates up in the Open-Meteo geocoder (for the manual city). */
async function geocodeCity(city: string): Promise<{ lat: number; lon: number; name: string } | null> {
  if (!city) return null;
  try {
    const url = `${OPEN_METEO_GEOCODE}?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
    const res = await withTimeout(fetch(url), FORECAST_TIMEOUT_MS);
    if (!res || !res.ok) return null;
    const json = await res.json();
    const hit = json?.results?.[0];
    if (!hit) return null;
    return {
      lat: Math.round(Number(hit.latitude) * 100) / 100,
      lon: Math.round(Number(hit.longitude) * 100) / 100,
      name: hit.name || city,
    };
  } catch {
    return null;
  }
}

/** Fetch and cache the forecast for a city the user typed in. */
export async function fetchWeatherForCity(city: string): Promise<WeatherNow | null> {
  const hit = await geocodeCity(city.trim());
  if (!hit) {
    lastFailure = 'no-city';
    return null;
  }
  const weather = await fetchForecast(hit.lat, hit.lon, hit.name);
  if (!weather) {
    lastFailure = 'network-error';
    return null;
  }
  await writeCache(weather);
  lastFailure = null;
  return weather;
}

/** The forecast for the given coordinates — one network attempt, then one retry after a short pause (a single dropped request must not strand the user on a stale reading). */
async function fetchForecast(
  lat: number,
  lon: number,
  placeName: string,
): Promise<WeatherNow | null> {
  const first = await fetchForecastOnce(lat, lon, placeName);
  if (first) return first;
  await new Promise((resolve) => setTimeout(resolve, 400));
  return fetchForecastOnce(lat, lon, placeName);
}

async function fetchForecastOnce(
  lat: number,
  lon: number,
  placeName: string
): Promise<WeatherNow | null> {
  try {
    const params = [
      `latitude=${lat}`,
      `longitude=${lon}`,
      'current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day',
      'daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max',
      'timezone=auto',
      'forecast_days=1',
    ].join('&');
    const res = await withTimeout(
      fetch(`${OPEN_METEO_FORECAST}?${params}`),
      FORECAST_TIMEOUT_MS
    );
    if (!res || !res.ok) return null;
    const json = await res.json();
    const current = json?.current;
    const rawTemp = current?.temperature_2m;
    // `Number(null)` is 0 — explicitly reject missing values so we never
    // invent a fake "0°" reading from a broken API response.
    const tempC = rawTemp == null || rawTemp === '' ? Number.NaN : Number(rawTemp);
    // Never invent a temperature from a missing/bogus reading.
    if (!current || !Number.isFinite(tempC) || tempC < -90 || tempC > 60) return null;
    const daily = json?.daily || {};
    const { label, icon } = weatherCodeToLabel(current.weather_code);
    const feelsLikeC = Number(current.apparent_temperature);
    const humidity = Number(current.relative_humidity_2m);
    const minC = Number(daily.temperature_2m_min?.[0]);
    const maxC = Number(daily.temperature_2m_max?.[0]);
    return {
      tempC,
      feelsLikeC: Number.isFinite(feelsLikeC) ? feelsLikeC : tempC,
      humidity: Number.isFinite(humidity) ? humidity : 0,
      condition: label,
      icon,
      isDay: current.is_day === 1 || current.is_day === true,
      minC: Number.isFinite(minC) ? minC : tempC,
      maxC: Number.isFinite(maxC) ? maxC : tempC,
      precipChance: Number(daily.precipitation_probability_max?.[0]) || 0,
      lat,
      lon,
      placeName,
      fetchedAt: Date.now(),
    };
  } catch {
    return null;
  }
}

/**
 * The current weather.
 *
 * Order: fresh GPS reading → manual city → cached reading (up to a day old).
 * A force refresh bypasses the freshness cache but still falls back safely.
 * Every unsuccessful path records a `WeatherFailure` for the UI.
 */
export async function getWeather(force = false): Promise<WeatherNow | null> {
  lastFailure = null;
  const cached = await readCache();

  // Cold start with nothing cached: ask for location permission FIRST, before
  // any cache/manual-city shortcut. (Previously the unforced path could
  // return a stale reading or fall through to the manual city without ever
  // showing the OS prompt — the user reported "Meridian never asks for
  // location". The prompt must fire on the very first weather load.)
  const coldStart = !cached;
  if (!coldStart && !force && cached && Date.now() - cached.fetchedAt < FRESH_MS) return cached;

  // 1. The GPS — ask for the permission explicitly so the OS prompt can show.
  const granted = await ensureLocationPermission();
  if (granted) {
    const servicesOn = await locationServicesEnabled();
    // Some OEMs report location services as off while they are on, so a GPS
    // attempt is made either way; 'location-off' is only reported when the
    // attempt also finds nothing.
    {
      const gps = await getGpsPosition();
      if (gps) {
        let weather = await fetchForecast(gps.lat, gps.lon, '');
        if (weather) {
          // Keep the cached place name only while still near that place;
          // after a move, resolve the new one instead of showing the old city.
          const moved =
            !cached ||
            !cached.placeName ||
            Math.abs(cached.lat - gps.lat) > 0.05 ||
            Math.abs(cached.lon - gps.lon) > 0.05;
          const placeName = moved
            ? await resolvePlaceName(gps.lat, gps.lon)
            : cached.placeName;
          weather = { ...weather, placeName };
          await writeCache(weather);
          return weather;
        }
        lastFailure = 'network-error';
      } else {
        lastFailure = servicesOn ? 'no-location' : 'location-off';
      }
    }
  } else {
    lastFailure = 'permission-denied';
  }

  // 2. The manually picked city.
  const city = await getManualCity();
  if (city) {
    const hit = await geocodeCity(city);
    if (hit) {
      const weather = await fetchForecast(hit.lat, hit.lon, hit.name);
      if (weather) {
        await writeCache(weather);
        lastFailure = null;
        return weather;
      }
    }
    if (lastFailure === 'permission-denied' || lastFailure === 'no-location' || lastFailure === 'location-off') {
      lastFailure = 'no-city';
    }
  }

  // 3. The last known reading (up to a day old) — never fake a number.
  if (cached && Date.now() - cached.fetchedAt < STALE_MAX_MS) return cached;
  if (!lastFailure) lastFailure = cached ? 'network-error' : 'no-data';
  return null;
}

/** The one-line summary the widgets and the home card show. */
export function weatherSummary(weather: WeatherNow | null): string {
  if (!weather) return '—';
  const range = weather.maxC > weather.minC
    ? ` · ${formatTemp(weather.minC)}/${formatTemp(weather.maxC)}`
    : '';
  return `${formatTemp(weather.tempC)}${range}`;
}
