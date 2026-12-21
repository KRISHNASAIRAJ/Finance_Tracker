import { useReducedMotion } from 'framer-motion'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { AxisTooltip } from './chartShared'
import type { SeriesPoint } from './chartShared'

export function TrendLine({
  data,
  xKey = 'label',
  yKey = 'value',
  color = '#9B8CFF',
  height = 180,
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
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
        <CartesianGrid stroke="#1E1E22" vertical={false} />
        <XAxis
          dataKey={xKey}
          tick={{ fill: '#8E8E96', fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          minTickGap={24}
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
        <Line
          type="monotone"
          dataKey={yKey}
          stroke={color}
          strokeWidth={2}
          dot={{ r: 3, fill: color, strokeWidth: 0 }}
          activeDot={{ r: 5, fill: color, stroke: '#0A0A0C', strokeWidth: 2 }}
          animationBegin={reduce ? 0 : 150}
          animationDuration={reduce ? 0 : 1200}
          animationEasing="ease-out"
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
