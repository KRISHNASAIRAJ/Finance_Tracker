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
  // Whole-number counters (habits x/8, best streak) never animate: counting
  // through fractional intermediates ("6.90/8") was the reported habit bug,
  // and a stale animation finishing late could freeze the readout there.
  // They render the exact integer from the first frame.
  const instant = reduced || decimals <= 0;
  const [shown, setShown] = useState(instant ? value : 0);
  const anim = useRef(new Animated.Value(instant ? value : 0)).current;
  // The count-up flourish runs once, on first mount. Later value changes
  // (every cloud pull that lands) snap straight to the new figure —
  // re-timing the digits on each sync made headline numbers churn and
  // flicker while the user was reading them.
  const hasPlayedRef = useRef(instant);

  useEffect(() => {
    if (instant || hasPlayedRef.current) {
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
    const started = Animated.timing(anim, {
      toValue: value,
      duration,
      delay: 120,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    started.start(({ finished }) => {
      if (finished) {
        // Snap to the exact final value: the listener's epsilon filter could
        // otherwise leave the readout a hair short (e.g. 15.99 for 16).
        anim.setValue(value);
        setShown(value);
        hasPlayedRef.current = true;
      }
    });
    // Stop this run on cleanup: if `value` changes mid-animation (a sync
    // pull landing), the old timing must not finish later and snap the
    // readout back to its stale target.
    return () => {
      anim.removeListener(id);
      started.stop();
    };
  }, [value, anim, duration, reduced, decimals, instant]);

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
