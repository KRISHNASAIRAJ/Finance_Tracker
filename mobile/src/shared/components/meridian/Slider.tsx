/**
 * Slider — a lightweight draggable value slider (no extra dependency).
 *
 * Drag anywhere on the track (a tap jumps there too); the value snaps to
 * `step` and is clamped to [min, max]. Screen-reader users get adjust actions.
 */
import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { mc } from '../../theme/meridian';

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  accent?: string;
  accessibilityLabel?: string;
}

export default function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  accent = mc.sky,
  accessibilityLabel,
}: Props) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  // The responder is created once; read the latest props through a ref.
  const opts = useRef({ value, min, max, step, onChange });
  opts.current = { value, min, max, step, onChange };

  const setFromX = (x: number) => {
    const w = widthRef.current;
    if (!w) return;
    const o = opts.current;
    const ratio = Math.max(0, Math.min(1, x / w));
    const stepped = Math.round((o.min + ratio * (o.max - o.min)) / o.step) * o.step;
    const next = Math.max(o.min, Math.min(o.max, stepped));
    if (next !== o.value) o.onChange(next);
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => setFromX(e.nativeEvent.locationX),
      onPanResponderMove: (e) => setFromX(e.nativeEvent.locationX),
    }),
  ).current;

  const range = max - min;
  const pct = range > 0 ? Math.max(0, Math.min(1, (value - min) / range)) : 0;
  const thumbLeft = Math.max(0, Math.min(width - 20, pct * width - 10));

  return (
    <View
      onLayout={(e) => {
        widthRef.current = e.nativeEvent.layout.width;
        setWidth(e.nativeEvent.layout.width);
      }}
      style={styles.hit}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const delta = e.nativeEvent.actionName === 'increment' ? step : -step;
        onChange(Math.max(min, Math.min(max, value + delta)));
      }}
      {...responder.panHandlers}
    >
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: accent }]} />
      </View>
      {width > 0 ? (
        <View style={[styles.thumb, { left: thumbLeft, borderColor: accent }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 40, justifyContent: 'center' },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: mc.track,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 3 },
  thumb: {
    position: 'absolute',
    top: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    backgroundColor: mc.card,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 3,
  },
});
