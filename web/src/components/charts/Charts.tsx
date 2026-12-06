/**
 * Chart wrappers — motion-designed per the LottieFiles motion-design skill
 * (Corporate/Premium instrument personality) + Remotion-style sequencing:
 *
 *  - Hero chart leads: area/line draws first (~1300ms ease-out expo),
 *    secondary charts follow ~150-250ms later.
 *  - Bars enter as a WAVE: 35ms stagger per bar, total cascade < 500ms,
 *    each bar decelerates into place (no overshoot — money stays calm).
 *  - Donut sweeps clockwise over 1000ms.
 *  - Tooltips are "light" elements: 120ms fade+scale settle (class chart-tip).
 *  - Numbers on the same card count up on the same ~800ms rhythm
 *    (see AnimatedNumber), so value and curve arrive together.
 *  - prefers-reduced-motion collapses every entrance to an instant state.
 *
 * Colors are the OxygenOS palette tokens (mobile/src/shared/theme/meridian.ts):
 * track #26262C, ink tooltip surface #1B1B20, mint #3EE6B0, red-soft #FF4D66.
 */
export * from './chartShared'
export * from './TrendArea'
export * from './TrendBars'
export * from './GroupedBars'
export * from './Donut'
export * from './TrendLine'
