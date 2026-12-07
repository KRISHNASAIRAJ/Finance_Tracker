/**
 * weather (web) — live weather from Open-Meteo (free, no API key), the same
 * service the mobile app uses. Location comes from the browser's foreground
 * geolocation while the page is open; coordinates are rounded to ~1 km.
 * Readings are cached in localStorage (15 min fresh, shown stale up to a
 * day) so the chip paints instantly and survives a failed refresh.
 */

export type WeatherIcon = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm'

export interface WeatherNow {
  tempC: number
  feelsLikeC: number
  humidity: number
  condition: string
  icon: WeatherIcon
  isDay: boolean
  minC: number
  maxC: number
  precipChance: number
  lat: number
  lon: number
  placeName: string
  fetchedAt: number
}

export type WeatherFailure =
  | 'permission-denied'
  | 'location-off'
  | 'no-location'
  | 'network-error'
  | 'no-data'

const CACHE_KEY = 'meridian_weather_cache'
const FRESH_MS = 15 * 60 * 1000
const STALE_MAX_MS = 24 * 60 * 60 * 1000
const FORECAST_TIMEOUT_MS = 8000

const OPEN_METEO_FORECAST = 'https://api.open-meteo.com/v1/forecast'
const REVERSE_GEOCODE = 'https://api.bigdatacloud.net/data/reverse-geocode-client'

/** The WMO weather codes → a label and an icon (mirrors the mobile service). */
export function weatherCodeToLabel(code: number): { label: string; icon: WeatherIcon } {
  const raw = Number(code)
  if (!Number.isFinite(raw)) return { label: 'Cloudy', icon: 'cloud' }
  const c = Math.round(raw)
  if (c < 0 || c > 99) return { label: 'Cloudy', icon: 'cloud' }
  if (c === 0) return { label: 'Clear sky', icon: 'sun' }
  if (c === 1) return { label: 'Mainly clear', icon: 'sun' }
  if (c === 2) return { label: 'Partly cloudy', icon: 'cloud' }
  if (c === 3) return { label: 'Overcast', icon: 'cloud' }
  if (c === 45 || c === 48) return { label: 'Fog', icon: 'cloud' }
  if (c >= 51 && c <= 57) return { label: 'Drizzle', icon: 'rain' }
  if (c >= 61 && c <= 67) return { label: 'Rain', icon: 'rain' }
  if (c >= 71 && c <= 77) return { label: 'Snow', icon: 'snow' }
  if (c >= 80 && c <= 82) return { label: 'Showers', icon: 'rain' }
  if (c === 85 || c === 86) return { label: 'Snow showers', icon: 'snow' }
  if (c >= 95) return { label: 'Thunderstorm', icon: 'storm' }
  return { label: 'Cloudy', icon: 'cloud' }
}

export function formatTemp(tempC: number): string {
  if (!Number.isFinite(tempC)) return '—'
  return `${Math.round(tempC)}°`
}

function readCache(): WeatherNow | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as WeatherNow
    if (!parsed || typeof parsed.tempC !== 'number' || !Number.isFinite(parsed.tempC)) return null
    return parsed
  } catch {
    return null
  }
}

/** The last reading — no GPS, no network (instant paint for the chip). */
export function getCachedWebWeather(): WeatherNow | null {
  return readCache()
}

function writeCache(weather: WeatherNow): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(weather))
  } catch (e) {
    // best-effort (storage full/blocked) — diagnostic only in dev
    if (import.meta.env.DEV) console.warn('[weather] cache write failed', e)
  }
}

function roundCoords(lat: number, lon: number): { lat: number; lon: number } {
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 }
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response | null> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { signal: controller.signal })
    return res.ok ? res : null
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

async function fetchForecastOnce(
  lat: number,
  lon: number,
  placeName: string,
): Promise<WeatherNow | null> {
  const params = [
    `latitude=${lat}`,
    `longitude=${lon}`,
    'current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day',
    'daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    'timezone=auto',
    'forecast_days=1',
  ].join('&')
  const res = await fetchWithTimeout(`${OPEN_METEO_FORECAST}?${params}`, FORECAST_TIMEOUT_MS)
  if (!res) return null
  try {
    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number | null
        apparent_temperature?: number
        relative_humidity_2m?: number
        weather_code?: number
        is_day?: number | boolean
      }
      daily?: {
        temperature_2m_min?: number[]
        temperature_2m_max?: number[]
        precipitation_probability_max?: number[]
      }
    }
    const current = json?.current
    const rawTemp = current?.temperature_2m
    const tempC = rawTemp == null ? Number.NaN : Number(rawTemp)
    if (!current || !Number.isFinite(tempC) || tempC < -90 || tempC > 60) return null
    const { label, icon } = weatherCodeToLabel(current.weather_code ?? Number.NaN)
    const feelsLikeC = Number(current.apparent_temperature)
    const minC = Number(json.daily?.temperature_2m_min?.[0])
    const maxC = Number(json.daily?.temperature_2m_max?.[0])
    return {
      tempC,
      feelsLikeC: Number.isFinite(feelsLikeC) ? feelsLikeC : tempC,
      humidity: Number(current.relative_humidity_2m) || 0,
      condition: label,
      icon,
      isDay: current.is_day === 1 || current.is_day === true,
      minC: Number.isFinite(minC) ? minC : tempC,
      maxC: Number.isFinite(maxC) ? maxC : tempC,
      precipChance: Number(json.daily?.precipitation_probability_max?.[0]) || 0,
      lat,
      lon,
      placeName,
      fetchedAt: Date.now(),
    }
  } catch {
    return null
  }
}

/** One network attempt, then one retry — a dropped request must not strand the user on a stale reading. */
async function fetchForecast(
  lat: number,
  lon: number,
  placeName: string,
): Promise<WeatherNow | null> {
  const first = await fetchForecastOnce(lat, lon, placeName)
  if (first) return first
  await new Promise((resolve) => window.setTimeout(resolve, 400))
  return fetchForecastOnce(lat, lon, placeName)
}

/** Best-effort place name for a fix (free reverse geocode, no key). */
async function resolvePlaceName(lat: number, lon: number): Promise<string> {
  const res = await fetchWithTimeout(
    `${REVERSE_GEOCODE}?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
    4000,
  )
  if (!res) return ''
  try {
    const json = (await res.json()) as { city?: string; locality?: string; principalSubdivision?: string }
    return json?.city || json?.locality || json?.principalSubdivision || ''
  } catch {
    return ''
  }
}

type PositionResult =
  | { lat: number; lon: number; failure: null }
  | { lat: null; lon: null; failure: WeatherFailure }

function getPositionOnce(): Promise<PositionResult> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) {
      resolve({ lat: null, lon: null, failure: 'no-location' })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const rounded = roundCoords(pos.coords.latitude, pos.coords.longitude)
        resolve({ lat: rounded.lat, lon: rounded.lon, failure: null })
      },
      (err) => {
        resolve({
          lat: null,
          lon: null,
          failure: err.code === err.PERMISSION_DENIED ? 'permission-denied' : 'no-location',
        })
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    )
  })
}

/**
 * While the page is open, report rounded coordinates when the device
 * position changes (foreground only). Returns an unsubscribe function.
 */
export function watchWebPosition(
  onPosition: (lat: number, lon: number) => void,
): (() => void) | null {
  if (!('geolocation' in navigator)) return null
  try {
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const rounded = roundCoords(pos.coords.latitude, pos.coords.longitude)
        onPosition(rounded.lat, rounded.lon)
      },
      () => {},
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  } catch {
    return null
  }
}

/**
 * The current weather for this browser's location. Fresh cache first
 * (unless forced), then geolocation + forecast, then the last reading.
 * Every unsuccessful path records a WeatherFailure for the UI.
 */
export async function getWebWeather(
  force = false,
): Promise<{ weather: WeatherNow | null; failure: WeatherFailure | null }> {
  const cached = readCache()
  if (!force && cached && Date.now() - cached.fetchedAt < FRESH_MS) {
    return { weather: cached, failure: null }
  }
  const staleFallback = cached && Date.now() - cached.fetchedAt < STALE_MAX_MS ? cached : null

  const pos = await getPositionOnce()
  if (pos.failure || pos.lat == null || pos.lon == null) {
    return { weather: staleFallback, failure: pos.failure ?? 'no-location' }
  }

  const moved =
    !cached ||
    !cached.placeName ||
    Math.abs(cached.lat - pos.lat) > 0.05 ||
    Math.abs(cached.lon - pos.lon) > 0.05
  const placeName = moved ? await resolvePlaceName(pos.lat, pos.lon) : cached.placeName
  const weather = await fetchForecast(pos.lat, pos.lon, placeName)
  if (weather) {
    writeCache(weather)
    return { weather, failure: null }
  }
  return { weather: staleFallback, failure: 'network-error' }
}
