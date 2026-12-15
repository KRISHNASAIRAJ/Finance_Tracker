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
 *
 * Opacity is NEVER animated — `pass 2` kept a 35% floor, but cards still
 * visibly faded in on every screen mount, which is exactly the reported
 * "fading issues". The springs now move/scale/tilt only, at full opacity
 * from the first frame.
 *
 * Runs exactly once on mount. Earlier versions listed `index`/`variant`
 * in the effect deps, so a list row whose position changed (a task
 * completed and sank, sync reordering rows) reset to opacity 0 and
 * replayed its entrance — rows visibly blinked during/after a fetch.
 * Capturing the mount-time params in a ref keeps the first entrance
 * identical while making later re-renders/reorders animation-neutral.
 */
import React, { useLayoutEffect, useRef } from 'react';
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
      // Snappy but not toy-like: enters from 0.94 and settles with damping 20.
      return { stiffness: 230, damping: 20, mass: 0.8 };
    default:
      return { stiffness: 175, damping: 18.5, mass: 0.85 };
  }
}

export default function Rise({
  index = 0,
  children,
  step = mm.stagger,
  distance = 16,
  variant = 'rise',
  style,
}: RiseProps) {
  const anim = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  const mountParams = useRef({ index, step, variant }).current;

  // Layout effect: start the spring before the first paint lands, so a
  // slow first mount (charts/layout) can't leave a blank, opacity-0
  // frame on screen while the effect queue drains.
  useLayoutEffect(() => {
    if (reduced) {
      anim.setValue(1);
      return undefined;
    }
    anim.setValue(0);
    const started = Animated.spring(anim, {
      toValue: 1,
      delay: Math.min(mountParams.index, 4) * Math.min(mountParams.step, 50),
      ...springFor(mountParams.variant),
      useNativeDriver: true,
    });
    started.start();
    return () => started.stop();
  }, [anim, reduced, mountParams]);

  const fromY = variant === 'drop' ? -distance * 2.6 : variant === 'pop' ? distance * 0.5 : distance;
  const fromScale = variant === 'drop' ? 0.94 : variant === 'pop' ? 0.94 : 0.965;
  const fromRotate = variant === 'drop' ? '-5deg' : '0deg';

  return (
    <Animated.View
      style={[
        styles.base,
        {
          // No opacity animation at all: the card is fully visible from
          // the first frame and only settles via transform (the pass-2
          // 35% floor still read as a fade on every screen).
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
