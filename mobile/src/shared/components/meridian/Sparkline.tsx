/**
 * Sparkline — a tiny trend line with no axes.
 *
 * The reference uses it inside holding rows.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { mm } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';
import { estimateLength, smoothPath, toPoints } from './chartMath';
import { IS_LIGHT } from '../../theme/themeMode';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
}

export default function Sparkline({
  data,
  width = 56,
  height = 24,
  color = IS_LIGHT ? '#FF4B1F' : '#3EE6B0',
  strokeWidth = 2,
}: SparklineProps) {
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(0)).current;

  const points = useMemo(
    () => (data.length < 2 ? [] : toPoints(data, width, height, 3, 3)),
    [data, width, height]
  );
  const path = useMemo(() => (points.length < 2 ? '' : smoothPath(points)), [points]);
  // Real (estimated) length instead of a hard-coded 2000: with a 2000 dash
  // on a ~70px path the whole line popped in at ~3% of the draw instead
  // of drawing progressively — a blink on every holding row mount.
  const len = useMemo(() => estimateLength(points), [points]);

  const hasDrawnRef = useRef(false);
  useEffect(() => {
    if (reduced || hasDrawnRef.current) {
      anim.setValue(1);
      hasDrawnRef.current = true;
      return;
    }
    hasDrawnRef.current = true;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: mm.draw,
      delay: 120,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [anim, path, reduced]);

  if (!path) return <View style={{ width, height }} />;

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <AnimatedPath
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`${len} ${len}`}
          strokeDashoffset={anim.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })}
        />
      </Svg>
    </View>
  );
}
