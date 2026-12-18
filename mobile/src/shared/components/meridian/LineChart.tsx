/**
 * LineChart — a soft trend line that draws itself in 1.6s.
 *
 * Optionally fills the area under the line and can draw a dashed reference
 * line (the average / target).
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import { mc, mm } from '../../theme/meridian';
import useReducedMotion from './useReducedMotion';
import { estimateLength, nearestIndexByX, smoothPath, toPoints, type Point } from './chartMath';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface LineChartProps {
  data: number[];
  width: number;
  height?: number;
  color?: string;
  /** Fill the area under the line with a soft gradient. */
  area?: boolean;
  /** A dashed horizontal reference line at this value. */
  reference?: number;
  referenceColor?: string;
  referenceLabel?: string;
  /** Draw a dot on the last point. */
  endDot?: boolean;
  /**
   * Opt-in tap/drag scrubbing: when `onSelectPoint` is provided, touches on
   * the chart report the nearest point index; `selectedIndex` draws the
   * marker (vertical guide + dot) at that point. Omit both for a static chart.
   */
  selectedIndex?: number | null;
  onSelectPoint?: (index: number) => void;
  paddingTop?: number;
  paddingBottom?: number;
  style?: StyleProp<ViewStyle>;
  duration?: number;
  delay?: number;
}

export default function LineChart({
  data,
  width,
  height = 90,
  color = mc.red,
  area = false,
  reference,
  referenceColor = mc.sky,
  referenceLabel,
  endDot = false,
  selectedIndex = null,
  onSelectPoint,
  paddingTop = 8,
  paddingBottom = 8,
  style,
  duration = mm.draw,
  delay = 200,
}: LineChartProps) {
  const reduced = useReducedMotion();
  const anim = useRef(new Animated.Value(0)).current;

  const points: Point[] = useMemo(
    () => toPoints(data, width, height, paddingTop, paddingBottom),
    [data, width, height, paddingTop, paddingBottom]
  );

  const path = useMemo(() => smoothPath(points), [points]);

  const areaPath = useMemo(() => {
    if (!area || points.length === 0) return '';
    const base = height - paddingBottom;
    return `${path} L${round(points[points.length - 1].x)},${round(base)} L${round(points[0].x)},${round(base)} Z`;
  }, [area, path, points, height, paddingBottom]);

  // Dash length from the synchronous estimate — never measured async.
  // The old measured-in-effect version rendered frame 1 with len=0
  // (dasharray "0 0" = fully visible line), then swapped in the real
  // length mid-draw and the line visibly jumped/hid/redrew (flicker on
  // every first chart mount). The polyline estimate is within a few
  // percent of the smooth curve and, critically, stable from frame 1;
  // at anim=1 the offset is 0 so the final line is exact regardless.
  const len = useMemo(() => estimateLength(points), [points]);

  const hasDrawnRef = useRef(false);
  useEffect(() => {
    if (reduced || hasDrawnRef.current) {
      // Data updates after the first draw snap to the final state instead
      // of restarting the draw — restarting flickered on every sync.
      anim.setValue(1);
      hasDrawnRef.current = true;
      return;
    }
    hasDrawnRef.current = true;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [anim, duration, delay, reduced, path]);

  // The reference line must always be inside the plotted range, or a target
  // above (or an entry line below) every value would be drawn off-canvas.
  const scaleValues = reference !== undefined ? [...data, reference] : data;
  const min = scaleValues.length ? Math.min(...scaleValues) : 0;
  const max = scaleValues.length ? Math.max(...scaleValues) : 0;
  const innerH = Math.max(1, height - paddingTop - paddingBottom);
  const refY =
    reference !== undefined
      ? paddingTop + innerH - ((reference - min) / ((max - min) || 1)) * innerH
      : null;

  const gradientId = `ln${Math.abs(hashCode(color))}`;

  const selectedPoint =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < points.length
      ? points[selectedIndex]
      : null;

  const handleTouch = (e: any) => {
    if (!onSelectPoint || points.length === 0) return;
    const x = e?.nativeEvent?.locationX;
    if (typeof x !== 'number') return;
    onSelectPoint(nearestIndexByX(points, x));
  };

  return (
    <View
      style={[{ width, height }, style]}
      onTouchStart={onSelectPoint ? handleTouch : undefined}
      onTouchMove={onSelectPoint ? handleTouch : undefined}
    >
      <Svg width={width} height={height}>
        {area ? (
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity="0.18" />
              <Stop offset="1" stopColor={color} stopOpacity="0" />
            </LinearGradient>
          </Defs>
        ) : null}

        {refY !== null ? (
          <Line
            x1={0}
            y1={refY}
            x2={width}
            y2={refY}
            stroke={referenceColor}
            strokeWidth={1}
            strokeDasharray="4 5"
            opacity={0.6}
          />
        ) : null}

        {area && areaPath ? <AnimatedPath d={areaPath} fill={`url(#${gradientId})`} /> : null}

        {points.length > 1 ? (
          <AnimatedPath
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${len} ${len}`}
            strokeDashoffset={anim.interpolate({
              inputRange: [0, 1],
              outputRange: [len, 0],
            })}
          />
        ) : null}

        {endDot && points.length > 0 ? (
          <AnimatedCircle
            cx={points[points.length - 1].x}
            cy={points[points.length - 1].y}
            r={5}
            fill={color}
          />
        ) : null}

        {selectedPoint ? (
          <>
            <Line
              x1={selectedPoint.x}
              y1={paddingTop}
              x2={selectedPoint.x}
              y2={height - paddingBottom}
              stroke={color}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.55}
            />
            <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={6} fill={color} opacity={0.25} />
            <Circle cx={selectedPoint.x} cy={selectedPoint.y} r={3.5} fill={color} />
          </>
        ) : null}
      </Svg>

      {referenceLabel && refY !== null ? (
        <Text style={[styles.refText, { color: referenceColor, top: Math.max(0, refY - 15) }]}>
          {referenceLabel}
        </Text>
      ) : null}
    </View>
  );
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return h;
}

const styles = StyleSheet.create({
  refText: {
    position: 'absolute',
    right: 0,
    fontSize: 11,
    fontWeight: '600',
  },
});
