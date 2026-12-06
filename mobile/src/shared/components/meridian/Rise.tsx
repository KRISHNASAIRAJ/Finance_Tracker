/**
 * Rise — the card entrance micro-animation.
 *
 * Cards pop in together with a spring (scale + rise + fade) and only a
 * whisper of stagger (36ms, capped at 4 steps) — the reference feel is
 * cards settling as one lively group, not one-by-one drops. Honours the
 * system "reduce motion" setting.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { mm } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';

interface RiseProps {
  /** Stagger position (0 = first card). */
  index?: number;
  children: React.ReactNode;
  /** Per-card delay in ms. */
  step?: number;
  /** Vertical travel in px. */
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

export default function Rise({
  index = 0,
  children,
  step = mm.stagger,
  distance = 14,
  duration = mm.rise,
  style,
}: RiseProps) {
  const anim = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      anim.setValue(1);
      return;
    }
    anim.setValue(0);
    Animated.spring(anim, {
      toValue: 1,
      delay: Math.min(index, 4) * 36,
      stiffness: 190,
      damping: 21,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [anim, index, step, duration, reduced]);

  return (
    <Animated.View
      style={[
        styles.base,
        {
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.965, 1] }) },
          ],
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: 'transparent' },
});
