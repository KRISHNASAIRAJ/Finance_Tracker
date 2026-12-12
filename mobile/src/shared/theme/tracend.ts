import { StyleSheet } from 'react-native';

import { initialThemeMode } from './themeMode';

/**
 * Tracend design system — kinetic precision, instrument-readout aesthetic.
 * Single source of truth for all Meridian styling.
 *
 * Dual palette (see themeMode.ts): `tcDark` is the original design and the
 * default — light mode only OVERRIDES token values at load, so every dark
 * pixel stays exactly as shipped. The light palette is the guanmo_ai
 * widget-grid system: `#EDEDE8` page, pure white/black cards, one signal
 * orange `#FF4B1F`, ink text, muted greys. Selected once at module load
 * from the persisted mode stashed by the entry bootstrap.
 */

// ─── Colors (dark — the original design, unchanged) ───────
const tcDark = {
  // Core canvas - Meridian v2: one near-black page, flat card surfaces.
  canvas: '#0A0A0C',
  surface: '#131316',
  surfaceRaised: '#1B1B20',
  surfaceElevated: '#202020',
  surfaceDim: '#0A0A0C',
  surfaceBright: '#26262C',
  surfaceContainerLowest: '#050506',
  surfaceContainerLow: '#0A0A0C',
  surfaceContainer: '#131316',
  surfaceContainerHigh: '#1B1B20',
  surfaceContainerHighest: '#26262C',
  surfaceTint: '#F2F2F4',
  surfaceVariant: '#1B1B20',
  surfaceTinted: 'rgba(255, 255, 255, 0.05)',

  // Text
  textPrimary: '#F2F2F4',
  textSecondary: '#8E8E96',
  textMuted: '#6E6E76',
  textInverse: '#0A0A0C',
  onBackground: '#F2F2F4',

  // Legacy text tokens (maps from old colors.ts)
  onSurface: '#F2F2F4',
  onSurfaceVariant: '#8E8E96',

  // Semantic actions
  action: '#F2F2F4',
  actionDim: 'rgba(242, 242, 244, 0.12)',
  actionStrong: 'rgba(242, 242, 244, 0.25)',
  onAction: '#0A0A0C',

  // Macronutrients (kept distinct from the finance/sleep accents)
  protein: '#9BA5FF',
  proteinBg: 'rgba(155, 165, 255, 0.1)',
  carbs: '#59D6C7',
  carbsBg: 'rgba(89, 214, 199, 0.1)',
  fat: '#FF887D',
  fatBg: 'rgba(255, 136, 125, 0.1)',
  calories: '#F2F2F4',

  // Status - colour by meaning
  stable: '#3EE6B0',
  stableDim: 'rgba(62, 230, 176, 0.12)',
  attention: '#FF4D66',
  attentionDim: 'rgba(255, 77, 102, 0.12)',
  chartreuse: '#3EE6B0',
  amber: '#FFB547',
  amberDim: 'rgba(255, 181, 71, 0.12)',

  // Legacy compatibility
  primary: '#F2F2F4',
  primaryContainer: 'rgba(242, 242, 244, 0.15)',
  onPrimary: '#0A0A0C',
  onPrimaryContainer: '#F2F2F4',
  primaryFixed: '#F2F2F4',
  primaryFixedDim: 'rgba(242, 242, 244, 0.3)',
  onPrimaryFixed: '#0A0A0C',
  onPrimaryFixedVariant: '#F2F2F4',
  inversePrimary: '#F2F2F4',

  secondary: '#8E8E96',
  secondaryContainer: 'rgba(242, 242, 244, 0.12)',
  onSecondary: '#0A0A0C',
  onSecondaryContainer: '#F2F2F4',
  secondaryFixed: '#8E8E96',
  secondaryFixedDim: 'rgba(242, 242, 244, 0.3)',
  onSecondaryFixed: '#0A0A0C',
  onSecondaryFixedVariant: '#F2F2F4',

  tertiary: '#9B8CFF',
  tertiaryContainer: 'rgba(155, 140, 255, 0.14)',
  onTertiary: '#0A0A0C',
  onTertiaryContainer: '#F2F2F4',
  tertiaryFixed: '#9B8CFF',
  tertiaryFixedDim: 'rgba(155, 140, 255, 0.3)',
  onTertiaryFixed: '#0A0A0C',
  onTertiaryFixedVariant: '#F2F2F4',

  error: '#EB0028',
  errorContainer: 'rgba(235, 0, 40, 0.12)',
  onError: '#FFFFFF',
  onErrorContainer: '#F2F2F4',
  success: '#3EE6B0',
  successContainer: 'rgba(62, 230, 176, 0.12)',
  warning: '#FFB547',
  warningContainer: 'rgba(255, 181, 71, 0.12)',

  // Borders
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.18)',
  borderFocus: 'rgba(255, 255, 255, 0.28)',
  borderMuted: 'rgba(255, 255, 255, 0.06)',
  outline: 'rgba(242, 242, 244, 0.28)',
  outlineVariant: 'rgba(242, 242, 244, 0.12)',

  // Misc
  inverseSurface: '#F2F2F4',
  inverseOnSurface: '#0A0A0C',
  background: '#0A0A0C',

  // ── Guanmo light-design anchors (unused by the dark design) ──
  /** The one accent of the light design. */
  signal: '#FF4B1F',
  /** Light page behind the cards. */
  page: '#EDEDE8',
  /** Pure black widget card. */
  cardBlack: '#101010',
  /** Pure white widget card. */
  cardWhite: '#FFFFFF',
  /** Ink used as a full-strength colour (losses, destructive) in light. */
  inkSolid: '#141310',
  /** Track colour inside a black widget card. */
  trackOnBlack: '#2A2A2A',
} as const;

/** Light-mode overrides — only the values that change; the rest inherit. */
const tcLightOverrides: { [K in keyof typeof tcDark]?: string } = {
  // Page & surfaces: light page, white cards, pale wells.
  canvas: '#EDEDE8',
  surface: '#FFFFFF',
  surfaceRaised: '#F7F7F4',
  surfaceElevated: '#FFFFFF',
  surfaceDim: '#EDEDE8',
  surfaceBright: '#F2F2EE',
  surfaceContainerLowest: '#EDEDE8',
  surfaceContainerLow: '#F7F7F4',
  surfaceContainer: '#FFFFFF',
  surfaceContainerHigh: '#F2F2EE',
  surfaceContainerHighest: '#FFFFFF',
  surfaceTint: '#141310',
  surfaceVariant: '#F2F2EE',
  surfaceTinted: 'rgba(20, 19, 16, 0.05)',

  // Type: ink on white, reference greys for secondary copy.
  textPrimary: '#141310',
  textSecondary: '#8B8B88',
  textMuted: '#9A9A95',
  textInverse: '#FFFFFF',
  onBackground: '#141310',
  onSurface: '#141310',
  onSurfaceVariant: '#8B8B88',

  // Actions: black buttons with white type (the reference's dark pills);
  // the orange signal is reserved for highlights, fills and active states.
  action: '#101010',
  actionDim: 'rgba(20, 19, 16, 0.08)',
  actionStrong: 'rgba(20, 19, 16, 0.16)',
  onAction: '#FFFFFF',

  // Macros: single-accent system — protein = signal, carbs = ink, fat = grey.
  protein: '#FF4B1F',
  proteinBg: 'rgba(255, 75, 31, 0.10)',
  carbs: '#141310',
  carbsBg: 'rgba(20, 19, 16, 0.06)',
  fat: '#8B8B88',
  fatBg: 'rgba(20, 19, 16, 0.05)',
  calories: '#141310',

  // Status: gains/highlights go signal orange; attention/loss goes ink
  // (the − sign carries the meaning, per the pick-one-accent brief).
  stable: '#FF4B1F',
  stableDim: 'rgba(255, 75, 31, 0.10)',
  attention: '#141310',
  attentionDim: 'rgba(20, 19, 16, 0.06)',
  chartreuse: '#FF4B1F',
  amber: '#FF4B1F',
  amberDim: 'rgba(255, 75, 31, 0.10)',

  // Legacy primary family now mirrors the black action buttons.
  primary: '#101010',
  primaryContainer: 'rgba(20, 19, 16, 0.08)',
  onPrimary: '#FFFFFF',
  onPrimaryContainer: '#141310',
  primaryFixed: '#101010',
  primaryFixedDim: '#2A2A2A',
  onPrimaryFixed: '#FFFFFF',
  onPrimaryFixedVariant: '#EDEDE8',
  inversePrimary: '#FF4B1F',

  secondary: '#8B8B88',
  secondaryContainer: '#F2F2EE',
  onSecondary: '#141310',
  secondaryFixed: '#F2F2EE',
  secondaryFixedDim: '#EBEBE8',
  onSecondaryFixed: '#141310',
  onSecondaryFixedVariant: '#8B8B88',

  tertiary: '#FF4B1F',
  tertiaryContainer: 'rgba(255, 75, 31, 0.12)',
  onTertiary: '#FFFFFF',
  onTertiaryContainer: '#D9380D',
  tertiaryFixed: '#FF4B1F',
  tertiaryFixedDim: '#D9380D',
  onTertiaryFixed: '#FFFFFF',
  onTertiaryFixedVariant: '#FFC9B8',

  error: '#141310',
  errorContainer: 'rgba(20, 19, 16, 0.06)',
  onError: '#FFFFFF',
  onErrorContainer: '#141310',
  success: '#FF4B1F',
  successContainer: 'rgba(255, 75, 31, 0.10)',
  warning: '#FF4B1F',
  warningContainer: 'rgba(255, 75, 31, 0.10)',

  border: 'rgba(20, 19, 16, 0.09)',
  borderStrong: 'rgba(20, 19, 16, 0.18)',
  borderFocus: 'rgba(255, 75, 31, 0.55)',
  borderMuted: 'rgba(20, 19, 16, 0.06)',
  outline: 'rgba(20, 19, 16, 0.28)',
  outlineVariant: 'rgba(20, 19, 16, 0.10)',

  inverseSurface: '#101010',
  inverseOnSurface: '#FFFFFF',
  background: '#EDEDE8',
};

/** The active palette for this launch (dark by default, unchanged). */
export const tc = {
  ...tcDark,
  ...(initialThemeMode === 'light' ? tcLightOverrides : {}),
};

// ─── Glass Noir 2.0 — depth + glow tokens ────────────────
const glassDark = {
  fill: 'rgba(255, 255, 255, 0.07)',
  fillStrong: 'rgba(255, 255, 255, 0.11)',
  border: 'rgba(255, 255, 255, 0.18)',
  borderSoft: 'rgba(255, 255, 255, 0.10)',
  highlight: 'rgba(255, 255, 255, 0.30)',
  track: 'rgba(255, 255, 255, 0.07)',
} as const;

/** Light mode has no glass: opaque white cards, ink hairlines. */
const glassLight = {
  fill: '#FFFFFF',
  fillStrong: '#F2F2EE',
  border: 'rgba(20, 19, 16, 0.08)',
  borderSoft: 'rgba(20, 19, 16, 0.06)',
  highlight: 'rgba(255, 255, 255, 0.65)',
  track: '#EBEBE8',
} as const;

export const glass = initialThemeMode === 'light' ? glassLight : glassDark;

const glowDark = {
  indigo: '#9B8CFF',
  teal: '#3EE6B0',
  pink: '#FF4D66',
  cyan: '#4DA3FF',
  amber: '#FFB547',
  chartreuse: '#3EE6B0',
} as const;

/** Light mode: every glow collapses to the single signal orange. */
const glowLight = {
  indigo: '#FF4B1F',
  teal: '#FF4B1F',
  pink: '#FF4B1F',
  cyan: '#FF4B1F',
  amber: '#FF4B1F',
  chartreuse: '#FF4B1F',
} as const;

export const glow = initialThemeMode === 'light' ? glowLight : glowDark;

// LinearGradient color pairs for chips, heroes and accents
const gradDark = {
  indigo: ['#9B8CFF', '#5F4FD6'] as const,
  teal: ['#3EE6B0', '#1D9E77'] as const,
  pink: ['#FF4D66', '#C10020'] as const,
  cyan: ['#4DA3FF', '#1F6FCC'] as const,
  lavender: ['#C3B7FF', '#9B8CFF'] as const,
  amber: ['#FFB547', '#D98A12'] as const,
  rose: ['#FF8A9C', '#EB0028'] as const,
  surface: ['rgba(255,255,255,0.07)', 'rgba(255,255,255,0.02)'] as const,
  heroIndigo: ['rgba(155,140,255,0.22)', 'rgba(22,20,40,0.72)'] as const,
  heroTeal: ['rgba(62,230,176,0.18)', 'rgba(12,32,28,0.72)'] as const,
};

/** Light mode: gradients become signal-orange washes / white sheens. */
const gradLight = {
  indigo: ['#FF7A4D', '#FF4B1F'] as const,
  teal: ['#FF7A4D', '#FF4B1F'] as const,
  pink: ['#FF7A4D', '#FF4B1F'] as const,
  cyan: ['#FF7A4D', '#FF4B1F'] as const,
  lavender: ['#FFB59B', '#FF4B1F'] as const,
  amber: ['#FF7A4D', '#FF4B1F'] as const,
  rose: ['#FF8A6B', '#FF4B1F'] as const,
  surface: ['#FFFFFF', '#F7F7F4'] as const,
  heroIndigo: ['rgba(255,75,31,0.16)', 'rgba(255,75,31,0.03)'] as const,
  heroTeal: ['rgba(255,75,31,0.12)', 'rgba(255,75,31,0.02)'] as const,
};

export const grad = initialThemeMode === 'light' ? gradLight : gradDark;

// Legacy alias - some files import `colors` from here
export const colors = tc;

// Old alias for backward compatibility during migration
export { tc as TracendColors };

// ─── Spacing ─────────────────────────────────────────────
export const ts = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
  gutter: 20,
  gutterCompact: 16,
  // Legacy aliases
  containerPadding: 20,
  stackGapSm: 8,
  stackGapMd: 16,
  stackGapLg: 24,
  cardPadding: 16,
  gridGutter: 12,
};

// Legacy alias
export const spacing = ts;

// ─── Radii ───────────────────────────────────────────────
// Dark keeps the original scale; light uses the reference's deep squircle
// corners (cards 28, rows/panels 24, chips stay pill-round via `full`).
export const tr = {
  sm: 8,
  DEFAULT: initialThemeMode === 'light' ? 16 : 12,
  md: initialThemeMode === 'light' ? 16 : 12,
  lg: initialThemeMode === 'light' ? 24 : 16,
  xl: initialThemeMode === 'light' ? 28 : 20,
  full: 9999,
};

// Legacy alias
export const rounded = tr;

// ─── Shared Styles ───────────────────────────────────────
export const card = {
  backgroundColor: tc.surface as string,
  borderRadius: initialThemeMode === 'light' ? tr.xl : tr.lg,
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: tc.border as string,
  overflow: 'hidden' as const,
  // Light cards float on the pale page with a soft shadow (reference);
  // dark keeps the flat bordered panel exactly as before.
  ...(initialThemeMode === 'light'
    ? {
        shadowColor: '#141310',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.08,
        shadowRadius: 18,
        elevation: 3,
      }
    : {}),
};

export const cardFocus = {
  ...card,
  borderColor: tc.borderFocus as string,
};

export const cardPlain = {
  backgroundColor: tc.surface as string,
  borderRadius: tr.DEFAULT,
};

export const sectionTitle = {
  fontSize: 10,
  fontWeight: '600' as const,
  color: tc.textSecondary as string,
  letterSpacing: 0.6,
  marginTop: 4,
};

export const dataLarge = {
  fontSize: 28,
  fontWeight: '700' as const,
  color: tc.textPrimary as string,
};

export const dataBase = {
  fontSize: 14,
  fontWeight: '500' as const,
  color: tc.textPrimary as string,
};

export const labelMuted = {
  fontSize: 10,
  fontWeight: '600' as const,
  color: tc.textMuted as string,
  textTransform: 'uppercase' as const,
  letterSpacing: 0.5,
};

// ─── Progress Bar ────────────────────────────────────────
// Dark: the original 1.5px hairline. Light: the reference's thick squircle
// bar (Fast-Charge widget) — 14px tall on a pale track.
const PROGRESS_H = initialThemeMode === 'light' ? 14 : 1.5;
export const progressTrack = {
  height: PROGRESS_H,
  backgroundColor: (initialThemeMode === 'light' ? '#EBEBE8' : 'rgba(198, 197, 215, 0.12)') as string,
  borderRadius: PROGRESS_H / 2,
  overflow: 'hidden' as const,
};

export const progressFill = (pct: number, color: string) => ({
  height: PROGRESS_H,
  width: `${Math.min(100, Math.max(0, pct))}%` as string,
  backgroundColor: color,
  borderRadius: PROGRESS_H / 2,
});

// ─── Macro dot helpers ───────────────────────────────────
export const macroDot = (color: string) => ({
  width: 6,
  height: 6,
  borderRadius: 3,
  backgroundColor: color,
});

// ─── Navigation Theme ────────────────────────────────────
export const navigationTheme = {
  dark: initialThemeMode !== 'light',
  colors: {
    primary: tc.action,
    background: tc.canvas,
    card: tc.surface,
    text: tc.textPrimary,
    border: tc.border,
    notification: tc.attention,
  },
  fonts: {
    regular: {
      fontFamily: 'System',
      fontWeight: '400' as const,
    },
    medium: {
      fontFamily: 'System',
      fontWeight: '500' as const,
    },
    bold: {
      fontFamily: 'System',
      fontWeight: '700' as const,
    },
    heavy: {
      fontFamily: 'System',
      fontWeight: '800' as const,
    },
  },
};
