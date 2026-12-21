/**
 * useWeather (web) — shared weather state for the topbar chip.
 *
 * Cached-first paint, then a fresh reading on mount, whenever the tab
 * becomes visible again, every 15 minutes while the page is open, and
 * whenever the browser reports the device moved to a new area — so the
 * reading updates while the app is in use instead of going stale.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  getCachedWebWeather,
  getWebWeather,
  watchWebPosition,
  type WeatherFailure,
  type WeatherNow,
} from '../lib/weather'

const CHECK_EVERY_MS = 15 * 60 * 1000

export interface WebWeatherViewController {
  weather: WeatherNow | null
  failure: WeatherFailure | null
  loading: boolean
  /** Force a fresh GPS + forecast fetch (asks for location if needed). */
  refresh: () => Promise<void>
}

export function useWeather(): WebWeatherViewController {
  const [weather, setWeather] = useState<WeatherNow | null>(null)
  const [failure, setFailure] = useState<WeatherFailure | null>(null)
  const [loading, setLoading] = useState(true)
  const seqRef = useRef(0)
  const latestFetchedAt = useRef(0)
  const latestCoords = useRef<{ lat: number; lon: number } | null>(null)

  const load = useCallback(async (force: boolean) => {
    const seq = ++seqRef.current
    const { weather: reading, failure: fail } = await getWebWeather(force)
    if (seq !== seqRef.current) return
    if (reading && reading.fetchedAt >= latestFetchedAt.current) {
      latestFetchedAt.current = reading.fetchedAt
      latestCoords.current = { lat: reading.lat, lon: reading.lon }
      setWeather(reading)
    }
    setFailure(fail)
    setLoading(false)
  }, [])

  useEffect(() => {
    const cached = getCachedWebWeather()
    if (cached && cached.fetchedAt >= latestFetchedAt.current) {
      latestFetchedAt.current = cached.fetchedAt
      latestCoords.current = { lat: cached.lat, lon: cached.lon }
      setWeather(cached)
    }
    void load(false)
    const timer = window.setInterval(() => void load(false), CHECK_EVERY_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load(false)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [load])

  // Follow the device while the page is open: refetch when it moves area.
  useEffect(() => {
    const stop = watchWebPosition((lat, lon) => {
      const current = latestCoords.current
      if (current && Math.abs(current.lat - lat) < 0.03 && Math.abs(current.lon - lon) < 0.03) {
        return
      }
      latestCoords.current = { lat, lon }
      void load(true)
    })
    return () => stop?.()
  }, [load])

  const refresh = useCallback(async () => {
    await load(true)
  }, [load])

  return { weather, failure, loading, refresh }
}

export default useWeather
