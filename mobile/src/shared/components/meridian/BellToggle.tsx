/**
 * BellToggle — a notification switch shaped as a bell.
 *
 * Interaction from UI Moments "Bell Toggle" (MIT, guanmo-ai/ui-moments):
 * turning it on swings the bell and pops the badge in; off draws a slash
 * across the bell. With "reduce motion" on, the slash and the badge still
 * show the state at a glance.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';

interface Props {
  value: boolean;
  onChange: (next: boolean) => void;
  accessibilityLabel?: string;
  /** The "on" colour of the bell and the badge (defaults to Meridian red). */
  accent?: string;
  size?: number;
}

export default function BellToggle({
  value,
  onChange,
  accessibilityLabel,
  accent = mc.red,
  size = 44,
}: Props) {
  const reduced = useReducedMotion();
  const swing = useRef(new Animated.Value(0)).current;
  const badge = useRef(new Animated.Value(value ? 1 : 0)).current;
  const slash = useRef(new Animated.Value(value ? 0 : 1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      // The initial state is already rendered - no animation on mount.
      first.current = false;
      return;
    }
    if (reduced) {
      swing.setValue(0);
      badge.setValue(value ? 1 : 0);
      slash.setValue(value ? 0 : 1);
      return;
    }
    if (value) {
      swing.setValue(0);
      Animated.timing(swing, {
        toValue: 1,
        duration: 760,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start(() => swing.setValue(0));
    }
    Animated.spring(badge, {
      toValue: value ? 1 : 0,
      friction: 5,
      tension: 140,
      useNativeDriver: true,
    }).start();
    Animated.timing(slash, {
      toValue: value ? 0 : 1,
      duration: 180,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [value, reduced, swing, badge, slash]);

  // The UI Moments swing keyframes: 0 → 18 → -15 → 11 → -7 → 0 degrees.
  const rotate = swing.interpolate({
    inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
    outputRange: ['0deg', '18deg', '-15deg', '11deg', '-7deg', '0deg'],
  });

  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel ?? 'Notifications'}
      hitSlop={8}
      style={({ pressed }) => [
        styles.btn,
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          borderColor: value ? accent : mc.line,
        },
        pressed && styles.pressed,
      ]}
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Ionicons
          name={value ? 'notifications' : 'notifications-outline'}
          size={Math.round(size * 0.45)}
          color={value ? accent : mc.textDim}
        />
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.slash,
          {
            width: size * 0.52,
            backgroundColor: mc.textDim,
            opacity: slash,
            transform: [{ rotate: '-45deg' }, { scaleX: slash }],
          },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.badge, { backgroundColor: accent, transform: [{ scale: badge }] }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    backgroundColor: mc.card,
  },
  pressed: {
    transform: [{ scale: 0.93 }],
  },
  slash: {
    position: 'absolute',
    height: 1.5,
    borderRadius: 1,
  },
  badge: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
