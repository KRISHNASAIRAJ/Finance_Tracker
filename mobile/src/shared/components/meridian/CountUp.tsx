/**
 * CountUp — a number that counts up to its value in 0.8s.
 *
 * Used for the big money and score readouts. Honours reduced motion by
 * jumping straight to the final value.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { mm } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';

interface CountUpProps {
  value: number;
  /** Formats the value for display. */
  format?: (n: number) => string;
  /** Decimal places when no `format` is given (default 2). Use 0 for day
   *  counters / counts — days have no decimals (the "15.99 days" bug). */
  decimals?: number;
  duration?: number;
  style?: StyleProp<TextStyle>;
  children?: (formatted: string) => React.ReactNode;
}

/** Display string for a (possibly mid-animation) count value. */
export function formatCountValue(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  return decimals <= 0 ? String(Math.round(value)) : value.toFixed(decimals);
}

export default function CountUp({
  value,
  format,
  decimals = 2,
  duration = mm.count,
  style,
  children,
}: CountUpProps) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const anim = useRef(new Animated.Value(reduced ? value : 0)).current;
  // The count-up flourish runs once, on first mount. Later value changes
  // (every cloud pull that lands) snap straight to the new figure —
  // re-timing the digits on each sync made headline numbers churn and
  // flicker while the user was reading them.
  const hasPlayedRef = useRef(reduced);

  useEffect(() => {
    if (reduced || hasPlayedRef.current) {
      anim.setValue(value);
      setShown(value);
      hasPlayedRef.current = true;
      return undefined;
    }
    const factor = 10 ** Math.max(0, decimals);
    const id = anim.addListener(({ value: v }) => {
      const next = Math.round(v * factor) / factor;
      setShown((prev) => (Math.abs(prev - next) >= 1 / factor / 10 ? next : prev));
    });
    Animated.timing(anim, {
      toValue: value,
      duration,
      delay: 120,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) {
        // Snap to the exact final value: the listener's epsilon filter could
        // otherwise leave the readout a hair short (e.g. 15.99 for 16).
        anim.setValue(value);
        setShown(value);
        hasPlayedRef.current = true;
      }
    });
    return () => anim.removeListener(id);
  }, [value, anim, duration, reduced, decimals]);

  const text = format ? format(shown) : formatCountValue(shown, decimals);

  if (children) {
    return <>{children(text)}</>;
  }

  return <Text style={[styles.text, style]}>{text}</Text>;
}

const styles = StyleSheet.create({
  text: {
    fontWeight: '500',
  },
});
