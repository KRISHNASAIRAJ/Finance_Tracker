/**
 * AuroraBackdrop — soft gradient orbs that drift behind hero content.
 *
 * The morphing aurora glow from the reference reels: large blurred colour
 * fields slowly wandering behind the header. Purely decorative — it never
 * intercepts touches, and under reduced motion it renders as a static wash.
 * Place it as an absolutely-positioned first child of a relative parent
 * (e.g. the top of a Screen's scroll content).
 */
import React, { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

interface OrbProps {
  color: string;
  size: number;
  /** Resting position. */
  anchor: ViewStyle;
  /** Drift amplitude in px. */
  driftX: number;
  driftY: number;
  /** One-way drift duration in ms. */
  duration: number;
}

function Orb({ color, size, anchor, driftX, driftY, duration }: OrbProps) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      t.value = 0;
      return;
    }
    t.value = withRepeat(
      withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [t, duration, reduced]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: t.value * driftX },
      { translateY: t.value * driftY },
      { scale: 1 + t.value * 0.12 },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.orb,
        { width: size, height: size, borderRadius: size / 2 },
        anchor,
        reduced ? undefined : animatedStyle,
      ]}
    >
      <LinearGradient
        colors={[color, 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.fill}
      />
    </Animated.View>
  );
}

interface AuroraBackdropProps {
  /** Overall wash strength (default 0.5 — subtle on the dark canvas). */
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

export default function AuroraBackdrop({ opacity = 0.5, style }: AuroraBackdropProps) {
  return (
    <View style={[styles.root, { opacity }, style]} pointerEvents="none" accessibilityElementsHidden>
      <Orb color="#7C6CFF" size={280} anchor={styles.orbTopLeft} driftX={36} driftY={22} duration={9000} />
      <Orb color="#2DD4BF" size={240} anchor={styles.orbTopRight} driftX={-30} driftY={28} duration={11000} />
      <Orb color="#FF9E64" size={200} anchor={styles.orbMid} driftX={24} driftY={-20} duration={13000} />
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
  orbMid: { top: 150, left: '35%' },
});
