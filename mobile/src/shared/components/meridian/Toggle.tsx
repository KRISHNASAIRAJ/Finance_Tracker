/**
 * Toggle — Ink Switch (guanmo-ai "UI Moments" Ink Switch, MIT).
 *
 * Monochrome pill switch: turning on floods the track with ink from the
 * knob (expanding circle), the knob springs across with a squash, its
 * centre dot shrinks away, and three droplets splash from the knob.
 * Proportions scale from the reference's 84x46 (knob 36, travel 38,
 * dot 12); the app default is 64 wide. Colours come from the Meridian
 * tokens so dark keeps the original look and light gets the ink-on-white
 * reference. Reduced motion snaps instantly.
 *
 * Copyright (c) 2026 guanmo-ai — MIT License (see ui-moments LICENSE).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { mc } from '../../theme/meridian';
import { IS_LIGHT } from '../../theme/themeMode';
import useReducedMotion from './useReducedMotion';

interface ToggleProps {
  value: boolean;
  onChange?: (next: boolean) => void;
  /** Ink fill colour. Defaults to the monochrome ink (mc.text). */
  accent?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Track width in dp (reference is 84; app default 64). */
  width?: number;
}

export default function Toggle({
  value,
  onChange,
  accent = mc.text,
  disabled,
  accessibilityLabel,
  width = 64,
}: ToggleProps) {
  const s = width / 84;
  const H = Math.round(46 * s);
  const KNOB = Math.round(36 * s);
  const PAD = Math.round(5 * s);
  const TRAVEL = width - 2 * PAD - KNOB;
  const DOT = Math.max(6, Math.round(12 * s));
  const DROP = Math.max(3, Math.round(5 * s));
  const knobCenterX = PAD + KNOB / 2;
  // Fill circle must cover the far corners from the knob centre.
  const fillMax = (2 * Math.hypot(width - knobCenterX, H / 2)) / KNOB;

  const knobX = useRef(new Animated.Value(value ? TRAVEL : 0)).current;
  const fillScale = useRef(new Animated.Value(value ? fillMax : 0)).current;
  const dotScale = useRef(new Animated.Value(value ? 0 : 1)).current;
  const knobSX = useRef(new Animated.Value(1)).current;
  const knobSY = useRef(new Animated.Value(1)).current;
  const drops = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  const reduced = useReducedMotion();
  const firstRun = useRef(true);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    if (reduced) {
      knobX.setValue(value ? TRAVEL : 0);
      fillScale.setValue(value ? fillMax : 0);
      dotScale.setValue(value ? 0 : 1);
      knobSX.setValue(1);
      knobSY.setValue(1);
      drops.forEach((d) => d.setValue(0));
      return;
    }
    Animated.spring(knobX, {
      toValue: value ? TRAVEL : 0,
      stiffness: 380,
      damping: 28,
      mass: 0.9,
      useNativeDriver: true,
    }).start();
    // Squash-and-stretch (reference: scale 1 → 1.3/.84 → .94/1.06 → 1 over 520ms).
    const leg = (sx: number, sy: number, duration: number) =>
      Animated.parallel([
        Animated.timing(knobSX, { toValue: sx, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(knobSY, { toValue: sy, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]);
    Animated.sequence([leg(1.3, 0.84, 166), leg(0.94, 1.06, 187), leg(1, 1, 167)]).start();
    // Ink flood in/out.
    Animated.timing(fillScale, {
      toValue: value ? fillMax : 0,
      duration: value ? 640 : 460,
      easing: value ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
    // Centre dot: vanishes when on (fast), returns when off (delayed).
    Animated.timing(dotScale, {
      toValue: value ? 0 : 1,
      duration: value ? 220 : 420,
      delay: value ? 0 : 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    if (value) {
      drops.forEach((d, i) => {
        d.setValue(0);
        Animated.timing(d, {
          toValue: 1,
          duration: 460,
          delay: 40 + i * 30,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      });
    }
  }, [value, reduced, TRAVEL, fillMax, drops, dotScale, fillScale, knobSX, knobSY, knobX]);

  const knobBg = IS_LIGHT ? mc.white : mc.raised;
  const top = (H - KNOB) / 2;

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => onChange?.(!value)}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      style={[styles.track, { width, height: H, borderRadius: H / 2 }, disabled && styles.disabled]}
    >
      {/* Ink flood */}
      <Animated.View
        style={[
          styles.fill,
          {
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            left: PAD,
            top,
            backgroundColor: accent,
            transform: [{ scale: fillScale }],
          },
        ]}
      />
      {/* Splash droplets (on turn-on only) */}
      {drops.map((d, i) => {
        const angle = ((-60 + i * 60) * Math.PI) / 180;
        const dx = Math.cos(angle) * (22 + i * 4) * s;
        const dy = Math.sin(angle) * 14 * s;
        return (
          <Animated.View
            key={i}
            style={[
              styles.drop,
              {
                width: DROP,
                height: DROP,
                borderRadius: DROP / 2,
                left: knobCenterX - DROP / 2,
                top: H / 2 - DROP / 2,
                backgroundColor: accent,
                opacity: d.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1, 0] }),
                transform: [
                  { translateX: d.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, dx, dx * 1.25] }) },
                  { translateY: d.interpolate({ inputRange: [0, 0.55, 1], outputRange: [0, dy, dy * 1.25] }) },
                  { scale: d.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 0.9, 0] }) },
                ],
              },
            ]}
          />
        );
      })}
      {/* Knob with centre dot */}
      <Animated.View
        style={[
          styles.knob,
          {
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            left: PAD,
            top,
            backgroundColor: knobBg,
            transform: [{ translateX: knobX }, { scaleX: knobSX }, { scaleY: knobSY }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.dot,
            {
              width: DOT,
              height: DOT,
              borderRadius: DOT / 2,
              backgroundColor: accent,
              transform: [{ scale: dotScale }],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: mc.track,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  fill: { position: 'absolute' },
  drop: { position: 'absolute' },
  knob: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 2,
  },
  dot: {},
});
