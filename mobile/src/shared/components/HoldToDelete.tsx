/**
 * HoldToDelete — an animated "hold to confirm" destructive button.
 *
 * Reference interaction: press and hold, a red fill sweeps across the button,
 * releasing early springs back. Only a completed hold fires onComplete, so a
 * destructive action can never happen from a stray tap.
 */
import React, { useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../theme/meridian';

interface Props {
  label?: string;
  onComplete: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const HOLD_MS = 850;

export default function HoldToDelete({ label = 'Hold to delete', onComplete, disabled, style }: Props) {
  const progress = useRef(new Animated.Value(0)).current;
  const run = useRef<Animated.CompositeAnimation | null>(null);
  const fired = useRef(false);

  const start = () => {
    if (disabled) return;
    fired.current = false;
    run.current?.stop();
    progress.setValue(0);
    run.current = Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    run.current.start(({ finished }) => {
      if (!finished) return;
      fired.current = true;
      progress.setValue(0);
      onComplete();
    });
  };

  const cancel = () => {
    run.current?.stop();
    if (fired.current) return;
    Animated.timing(progress, {
      toValue: 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  };

  // scaleX instead of width: the fill is a full-width layer anchored left,
  // so the hold runs entirely on the native thread (no layout per frame).
  const fillScale = progress;
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] });

  return (
    <Pressable
      onPressIn={start}
      onPressOut={cancel}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={style}
    >
      <Animated.View style={[styles.btn, { transform: [{ scale }] }, disabled && styles.disabled]}>
        <Animated.View style={[styles.fill, { transform: [{ scaleX: fillScale }] }]} />
        <Ionicons name="trash-outline" size={15} color="#FFFFFF" />
        <Text style={styles.label}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 50,
    borderRadius: 25,
    backgroundColor: mc.redDim,
    borderWidth: 1,
    borderColor: 'rgba(235, 0, 40, 0.35)',
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '100%',
    transformOrigin: 'left',
    backgroundColor: mc.red,
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabled: { opacity: 0.5 },
});
