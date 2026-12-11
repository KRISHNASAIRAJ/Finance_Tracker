/**
 * AuroraBackdrop — soft gradient orbs behind hero content.
 *
 * A STATIC colour wash anchored to the top corners. The earlier
 * version drifted/scaled its orbs on infinite Reanimated loops and
 * parked a third orb mid-screen — on device that read as constant
 * background flicker/pulsing, and the mid orb showed through gaps
 * between cards as a stray block while scrolling. A still wash keeps
 * the depth without any perpetual motion behind the content.
 * Purely decorative — it never intercepts touches.
 * Place it as an absolutely-positioned first child of a relative parent
 * (e.g. the top of a Screen's scroll content).
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface AuroraBackdropProps {
  /** Overall wash strength (default 0.38 — subtle on the dark canvas). */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

function Orb({ color, size, anchor }: { color: string; size: number; anchor: ViewStyle }) {
  return (
    <View
      style={[styles.orb, { width: size, height: size, borderRadius: size / 2 }, anchor]}
    >
      <LinearGradient
        colors={[color, 'transparent']}
        locations={[0, 0.82]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.fill}
      />
    </View>
  );
}

export default function AuroraBackdrop({ opacity = 0.38, style }: AuroraBackdropProps) {
  return (
    <View style={[styles.root, { opacity }, style]} pointerEvents="none" accessibilityElementsHidden>
      <Orb color="#7C6CFF" size={260} anchor={styles.orbTopLeft} />
      <Orb color="#2DD4BF" size={220} anchor={styles.orbTopRight} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
    overflow: 'hidden',
  },
  fill: { flex: 1 },
  orbTopLeft: { top: -110, left: -70 },
  orbTopRight: { top: -60, right: -90 },
});
