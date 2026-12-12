/**
 * themeMode — the dark/light appearance switch.
 *
 * Two complete designs ship side by side:
 *  - `dark`  — the original Meridian design (near-black canvas, glass cards,
 *              mint/red/violet semantics). UNCHANGED, and the default.
 *  - `light` — the guanmo_ai widget-grid design (light `#EDEDE8` page,
 *              pure black/white squircle cards, one signal-orange accent).
 *
 * Why "applies on next launch" on mobile: React Native `StyleSheet.create`
 * calls capture token values once when a module first evaluates, so there
 * is no safe in-session restyle of already-created sheets. Instead the
 * entry point (`mobile/index.tsx`) reads the persisted mode from
 * AsyncStorage BEFORE requiring the app, stashes it on `globalThis`, and
 * the theme modules below pick their palette from it at load. The More-tab
 * toggle persists the choice; the new look applies coherently on the next
 * cold start. Web switches instantly (CSS variables).
 */
export type ThemeMode = 'dark' | 'light';

/** AsyncStorage key holding the persisted choice ('dark' | 'light'). */
export const THEME_MODE_KEY = 'meridian-theme-mode';

const GLOBAL_KEY = '__MERIDIAN_THEME_MODE__';

function readGlobalMode(): ThemeMode {
  const g = globalThis as unknown as Record<string, unknown>;
  return g[GLOBAL_KEY] === 'light' ? 'light' : 'dark';
}

let current: ThemeMode = readGlobalMode();

/**
 * The mode this launch booted with. Theme modules freeze their palettes
 * from this at import time; structural light-only flourishes (tab pill,
 * black hero cards) branch on it so dark and light never mix mid-session.
 */
export const initialThemeMode: ThemeMode = current;

/** True when this launch is running the light (guanmo) design. */
export const IS_LIGHT = initialThemeMode === 'light';

export function getCurrentThemeMode(): ThemeMode {
  return current;
}

export function setCurrentThemeMode(mode: ThemeMode): void {
  current = mode;
  const g = globalThis as unknown as Record<string, unknown>;
  g[GLOBAL_KEY] = mode;
}

/** Called by the entry bootstrap before the app module is required. */
export function stashThemeMode(mode: ThemeMode): void {
  setCurrentThemeMode(mode);
}
