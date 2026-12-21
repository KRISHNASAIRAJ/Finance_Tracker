import { useId } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { AxisTooltip } from './chartShared'
import type { SeriesPoint } from './chartShared'

export function TrendArea({
  data,
  xKey = 'label',
  yKey = 'value',
  color = '#3EE6B0',
  height = 120,
  formatter,
}: {
  data: SeriesPoint[]
  xKey?: string
  yKey?: string
  color?: string
  height?: number
  formatter?: (v: number) => string
}) {
  const reduce = useReducedMotion()
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '')
  const gid = `grad-${color.replace('#', '')}-${rawId}`
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.32} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#1E1E22" vertical={false} />
        <XAxis
          dataKey={xKey}
          tick={{ fill: '#8E8E96', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          minTickGap={28}
        />
        <YAxis
          width={54}
          tick={{ fill: '#8E8E96', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          domain={[(dataMin: number) => Math.min(0, Math.floor(dataMin)), (dataMax: number) => Math.ceil(dataMax * 1.08)]}
          tickFormatter={(v: number) => (formatter ? formatter(v) : v.toLocaleString('en-IN'))}
        />
        <Tooltip
          content={<AxisTooltip formatter={formatter} />}
          cursor={{ stroke: 'rgba(242,242,244,0.18)', strokeDasharray: '4 4' }}
        />
        <Area
          type="monotone"
          dataKey={yKey}
          stroke={color}
          strokeWidth={2}
          fill={`url(#${gid})`}
          dot={false}
          activeDot={{ r: 4, fill: color, stroke: '#0A0A0C', strokeWidth: 2 }}
          animationBegin={reduce ? 0 : 120}
          animationDuration={reduce ? 0 : 1300}
          animationEasing="ease-out"
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/**
 * TrendBars — custom motion bars (not Recharts) so the entrance can be a
 * true wave: each bar grows from the baseline with a 35ms stagger and an
 * ease-out-expo settle. Hover scrubs a tooltip; keyboard focus works too.
 */
