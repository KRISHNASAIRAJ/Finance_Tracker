/**
 * LoginKeyArt — static art for the login key-morph (see AuthGate.tsx):
 * the metal access key and the password teeth meter.
 *
 * Colours are the OxygenOS palette shipped in the app (`op` in
 * theme/oneplus.ts, formerly the OxygenOS palette): surfaceHigh #26262C,
 * violet #9B8CFF, mint #3EE6B0. The key's silver gradients are material
 * shading, not theme colour.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { op } from '../theme/oneplus';
import { KEY_TEETH, keyTeethFilled } from './loginKey';

/** The metal key the particles converge into, teeth on the right like the reference. */
export function MetalKey({ width = 120 }: { width?: number }) {
  return (
    <Svg width={width} height={Math.round(width * 1.7)} viewBox="0 0 200 340">
      <Defs>
        <LinearGradient id="loginKeyMetal" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.32" stopColor="#C9CEDA" />
          <Stop offset="0.55" stopColor="#878FA3" />
          <Stop offset="0.78" stopColor="#E9ECF3" />
          <Stop offset="1" stopColor="#A6AEC0" />
        </LinearGradient>
        <LinearGradient id="loginKeyBlade" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#F4F6FA" />
          <Stop offset="0.5" stopColor="#B9C0CF" />
          <Stop offset="1" stopColor="#7E8698" />
        </LinearGradient>
      </Defs>
      <Path
        fill="url(#loginKeyMetal)"
        fillRule="evenodd"
        stroke="#5F6779"
        strokeWidth={1.4}
        d="M84 202 V26 a8 8 0 0 1 8 -8 h16 a8 8 0 0 1 8 8 v11 l22 8 v15 h-22 v20 h22 v15 h-22 v20 h22 v15 h-22 v20 h22 v15 h-22 v28 h-32 Z
           M52 226 a24 24 0 0 1 24-24 h48 a24 24 0 0 1 24 24 v78 a24 24 0 0 1-24 24 h-48 a24 24 0 0 1-24-24 z"
      />
      <Path fill="url(#loginKeyBlade)" d="M87 26 h7 v170 h-7 z" opacity={0.6} />
      <Rect x={80} y={264} width={40} height={13} rx={6.5} fill="#3C414E" />
      <SvgText x={100} y={250} textAnchor="middle" fontSize={13} fontWeight="700" fill="#4A5060" opacity={0.75}>
        MERIDIAN
      </SvgText>
    </Svg>
  );
}

const TEETH = [
  { x: 38, h: 11 }, { x: 52, h: 13 }, { x: 66, h: 10 },
  { x: 80, h: 13 }, { x: 94, h: 11 }, { x: 108, h: 13 },
];

/**
 * The little key under the subtitle: each password character cuts one more
 * tooth (capped at KEY_TEETH), turning mint when the key is complete.
 * Progress affordance only — the password is never encoded into the key art.
 */
export function KeyTeethMeter({ passwordLength }: { passwordLength: number }) {
  const filled = keyTeethFilled(passwordLength);
  const complete = filled === KEY_TEETH;
  return (
    <View style={styles.meter} accessibilityElementsHidden>
      <Svg width={132} height={30} viewBox="0 0 132 30">
        {/* #3A3A42 — mcDark checkbox/line-strong (not carried by opDark) */}
        <Rect x={5} y={4} width={16} height={16} rx={8} fill="none" stroke="#3A3A42" strokeWidth={2.5} />
        <Rect x={19} y={10} width={86} height={4.5} rx={2} fill="#3A3A42" />
        {TEETH.map((t, i) => (
          <Rect
            key={t.x}
            x={t.x}
            y={13}
            width={7}
            height={t.h}
            rx={1.5}
            fill={i < filled ? (complete ? op.mint : op.violet) : op.surfaceHigh}
          />
        ))}
      </Svg>
      <Text style={[styles.count, complete && styles.countDone]}>
        {filled}/{KEY_TEETH}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  meter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 18,
  },
  count: {
    fontSize: 10,
    letterSpacing: 1.2,
    color: op.faint,
    minWidth: 34,
  },
  countDone: {
    color: op.mint,
  },
});
