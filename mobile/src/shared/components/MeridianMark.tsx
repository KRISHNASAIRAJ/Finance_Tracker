/**
 * MeridianMark — the Meridian logo at its final drawn state: a red half-sun
 * on the horizon, a vertical meridian line and two reflection lines.
 *
 * Static counterpart of the launch animation in LoadingScreen, reused on the
 * sign-in gate and anywhere else the brand needs to appear.
 */
import React from 'react';
import Svg, { Circle, ClipPath, Defs, Line, Rect } from 'react-native-svg';

import { mc } from '../theme/meridian';
import { IS_LIGHT } from '../theme/themeMode';

const HORIZON_Y = 92;
const MERIDIAN_TOP = 8;
const MERIDIAN_BOTTOM = 118;
const HORIZON_WIDTH = 172;

interface Props {
  width?: number;
  height?: number;
}

export default function MeridianMark({ width = 140, height = 112 }: Props) {
  return (
    <Svg width={width} height={height} viewBox="0 0 200 160">
      <Defs>
        <ClipPath id="mark-aboveHorizon">
          <Rect x={0} y={0} width={200} height={HORIZON_Y} />
        </ClipPath>
      </Defs>

      {/* Sun, clipped to the region above the horizon */}
      <Circle
        cx={100}
        cy={HORIZON_Y}
        r={32}
        fill={IS_LIGHT ? mc.signal : mc.red}
        clipPath="url(#mark-aboveHorizon)"
      />

      {/* Meridian line */}
      <Line
        x1={100}
        y1={MERIDIAN_TOP}
        x2={100}
        y2={MERIDIAN_BOTTOM}
        stroke={IS_LIGHT ? '#141310' : mc.white}
        strokeWidth={2.4}
      />

      {/* Horizon */}
      <Rect
        x={100 - HORIZON_WIDTH / 2}
        y={HORIZON_Y - 1.25}
        width={HORIZON_WIDTH}
        height={2.5}
        rx={1.25}
        fill={IS_LIGHT ? '#141310' : mc.white}
      />

      {/* Reflection lines */}
      <Rect x={65} y={105} width={70} height={3} rx={1.5} fill={IS_LIGHT ? '#C9C9C2' : '#55555C'} />
      <Rect x={78} y={115} width={44} height={3} rx={1.5} fill={IS_LIGHT ? '#C9C9C2' : '#55555C'} />
    </Svg>
  );
}
