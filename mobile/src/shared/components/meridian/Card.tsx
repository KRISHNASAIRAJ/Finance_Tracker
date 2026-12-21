/**
 * Card — the Meridian glass panel.
 *
 * A translucent surface with a 1dp light edge and a soft diagonal sheen, so
 * every card reads as glass over the canvas. Tinted variants carry a meaning
 * (red attention, violet sleep, mint money, amber warning, sky bank).
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { mc, mr, alpha } from '../../theme/meridian';
import { IS_LIGHT } from '../../theme/themeMode';

export type CardTone = 'default' | 'alt' | 'red' | 'violet' | 'mint' | 'amber' | 'sky';

interface ToneStyle {
  /** The solid fallback fill (kept so screenshots and old surfaces hold). */
  base: string;
  /** The accent the glass is tinted with; null is the neutral pane. */
  tint: string | null;
  /** The 1dp edge. */
  border: string;
}

const TONE_STYLES: Record<CardTone, ToneStyle> = {
  default: { base: mc.card, tint: null, border: mc.glassBorder },
  alt: { base: mc.cardAlt, tint: null, border: mc.glassBorder },
  red: { base: mc.redTint, tint: mc.red, border: alpha(mc.red, 0.26) },
  violet: { base: mc.violetTint, tint: mc.violet, border: alpha(mc.violet, 0.26) },
  mint: { base: mc.mintDim, tint: mc.mint, border: alpha(mc.mint, 0.26) },
  amber: { base: mc.amberDim, tint: mc.amber, border: alpha(mc.amber, 0.26) },
  sky: { base: mc.skyDim, tint: mc.sky, border: alpha(mc.sky, 0.26) },
};

/** The diagonal sheen: brighter at the top-left, fading to nothing. */
function sheenFor(tint: string | null): readonly [string, string] {
  if (tint) {
    return [alpha(tint, IS_LIGHT ? 0.1 : 0.18), alpha(tint, IS_LIGHT ? 0.02 : 0.035)] as const;
  }
  return IS_LIGHT
    ? (['rgba(255,255,255,0.9)', 'rgba(255,255,255,0.5)'] as const)
    : (['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.012)'] as const);
}

interface CardProps {
  children: React.ReactNode;
  /** The surface tint. */
  tone?: CardTone;
  /** Padding inside the card (the reference uses 14). */
  pad?: boolean | number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

export default function Card({ children, tone = 'default', pad = true, radius = mr.card, style }: CardProps) {
  const padding = pad === true ? 14 : pad === false ? 0 : pad;
  const toneStyle = TONE_STYLES[tone];
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: toneStyle.base,
          borderColor: toneStyle.border,
          borderRadius: radius,
          padding: padding as number,
        },
        style,
      ]}
    >
      <LinearGradient
        colors={sheenFor(toneStyle.tint)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={StyleSheet.absoluteFillObject}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    borderWidth: 1,
    // Light cards float on the pale page (reference); dark stays flat.
    ...(IS_LIGHT
      ? {
          shadowColor: '#141310',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.08,
          shadowRadius: 18,
          elevation: 3,
        }
      : {}),
  },
});
