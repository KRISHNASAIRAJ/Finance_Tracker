/**
 * theme — the dark/light appearance switch (web).
 *
 * Dark is the shipped OxygenOS design (default); light is the guanmo
 * widget-grid design. Unlike mobile (style sheets freeze at boot), web
 * flips instantly: tokens are CSS variables swapped by
 * `html[data-theme="light"]` in index.css. The choice persists in
 * localStorage under the same key the mobile app uses, and an inline
 * pre-paint script in index.html applies it before first render.
 */
import { useCallback, useSyncExternalStore } from 'react'

export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'meridian-theme-mode'
const THEME_EVENT = 'meridian-theme-change'

export function getStoredThemeMode(): ThemeMode {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyThemeMode(mode: ThemeMode): void {
  document.documentElement.dataset.theme = mode
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // storage unavailable (private mode) — theme still applies this session
  }
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', mode === 'light' ? '#EDEDE8' : '#0A0A0C')
  window.dispatchEvent(new Event(THEME_EVENT))
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_EVENT, onChange)
  return () => window.removeEventListener(THEME_EVENT, onChange)
}

function getSnapshot(): ThemeMode {
  // The dataset is the source of truth once main.tsx has applied the
  // stored choice; fall back to storage before that first apply.
  const attr = document.documentElement.dataset.theme
  return attr === 'light' || attr === 'dark' ? attr : getStoredThemeMode()
}

/** Reactive [mode, setMode] for toggle UI. */
export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void] {
  const mode = useSyncExternalStore(subscribe, getSnapshot, () => 'dark' as ThemeMode)
  const setMode = useCallback((next: ThemeMode) => applyThemeMode(next), [])
  return [mode, setMode]
}
