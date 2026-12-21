/**
 * Entrance — shared staggered entrance animation (rise only, NO fade).
 *
 * Legacy screens (Meals planner, Career goals) still use this instead of
 * the Meridian `Rise`. It used to fade from opacity 0 in a plain effect —
 * the first frame was blank, then the card faded in (the reported
 * "fading issues") — and it replayed whenever `index` changed.
 *
 * Now mirrors Rise's contract: layout-effect start, mount-time params
 * captured once, transform-only motion at full opacity, reduce-motion
 * safe. New screens should prefer Rise; this stays for its two users.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, ViewStyle } from 'react-native';

import useReducedMotion from './meridian/useReducedMotion';

interface EntranceProps {
  /** Stagger position (0 = first card). Higher = later entrance. */
  index: number;
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  /** Per-step delay in ms (default 60). */
  step?: number;
  /** Vertical travel distance (default 18). */
  distance?: number;
  /** Duration in ms (default 420). */
  duration?: number;
}

export default function Entrance({
  index,
  children,
  style,
  step = 60,
  distance = 18,
  duration = 420,
}: EntranceProps) {
  const v = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  const mountParams = useRef({ index, step, duration }).current;

  useLayoutEffect(() => {
    if (reduced) {
      v.setValue(1);
      return undefined;
    }
    v.setValue(0);
    const started = Animated.timing(v, {
      toValue: 1,
      duration: mountParams.duration,
      delay: Math.min(mountParams.index, 8) * mountParams.step,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    started.start();
    return () => started.stop();
  }, [v, reduced, mountParams]);

  const animatedStyle = {
    // No opacity: fully visible from frame 1, only the lift animates.
    transform: [
      {
        translateY: v.interpolate({
          inputRange: [0, 1],
          outputRange: [distance, 0],
        }),
      },
    ],
  };

  return (
    <Animated.View style={[animatedStyle, styles.base, style]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: 'transparent' },
});
