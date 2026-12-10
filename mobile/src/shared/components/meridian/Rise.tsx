/**
 * Rise — the card entrance micro-animation.
 *
 * Cards settle in with spring physics. Three flavours, picked per card:
 *  - `rise` (default): gentle lift + scale, cards settling as one lively
 *    group with only a whisper of stagger (36ms, capped at 4 steps).
 *  - `drop`: the element falls in from above with a slight tilt and bounces
 *    past its resting place before settling — physics drop-in.
 *  - `pop`: scales up from 0.7 with an overshoot settle.
 * Honours the system "reduce motion" setting.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { mm } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';

export type RiseVariant = 'rise' | 'drop' | 'pop';

interface RiseProps {
  /** Stagger position (0 = first card). */
  index?: number;
  children: React.ReactNode;
  /** Per-card delay in ms. */
  step?: number;
  /** Vertical travel in px. */
  distance?: number;
  duration?: number;
  /** Entrance physics: gentle rise, bouncing drop-in, or overshoot pop. */
  variant?: RiseVariant;
  style?: StyleProp<ViewStyle>;
}

function springFor(variant: RiseVariant) {
  switch (variant) {
    case 'drop':
      // Low damping + heavier mass: falls, overshoots below rest, bounces back.
      return { stiffness: 150, damping: 12.5, mass: 1.05 };
    case 'pop':
      return { stiffness: 230, damping: 15, mass: 0.8 };
    default:
      return { stiffness: 190, damping: 21, mass: 0.85 };
  }
}

export default function Rise({
  index = 0,
  children,
  step = mm.stagger,
  distance = 14,
  duration = mm.rise,
  variant = 'rise',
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
      ...springFor(variant),
      useNativeDriver: true,
    }).start();
  }, [anim, index, step, duration, reduced, variant]);

  const fromY = variant === 'drop' ? -distance * 2.6 : variant === 'pop' ? distance * 0.5 : distance;
  const fromScale = variant === 'drop' ? 0.94 : variant === 'pop' ? 0.7 : 0.965;
  const fromRotate = variant === 'drop' ? '-5deg' : '0deg';

  return (
    <Animated.View
      style={[
        styles.base,
        {
          opacity: anim,
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [fromY, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [fromScale, 1] }) },
            { rotate: anim.interpolate({ inputRange: [0, 1], outputRange: [fromRotate, '0deg'] }) },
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
