/**
 * mealTheme — mode-aware fills shared across meal screens.
 * Input wells: faint white wash on dark cards, faint ink wash on white.
 */
import { IS_LIGHT } from '../../shared/theme/themeMode';

export function wellBg(alpha = 0.04): string {
  return IS_LIGHT ? `rgba(20,19,16,${alpha})` : `rgba(244,247,251,${alpha})`;
}

/** Hero card colours: black widget in light, surface card in dark. */
export const heroBg = IS_LIGHT ? '#101010' : undefined;
