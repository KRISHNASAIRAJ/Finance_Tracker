import { useReducedMotion } from 'framer-motion'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'

import { PieTip } from './chartShared'

export function Donut({
  data,
  height = 180,
  formatter,
  innerRadius = 55,
  outerRadius = 80,
  centerLabel,
}: {
  data: Array<{ name: string; value: number; color: string }>
  height?: number
  formatter?: (v: number) => string
  innerRadius?: number
  outerRadius?: number
  centerLabel?: string
}) {
  const reduce = useReducedMotion()
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Tooltip content={<PieTip formatter={formatter} />} />
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={innerRadius}
            outerRadius={outerRadius}
            paddingAngle={2}
            strokeWidth={0}
            animationBegin={reduce ? 0 : 250}
            animationDuration={reduce ? 0 : 1000}
            animationEasing="ease-out"
          >
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      {centerLabel && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] uppercase tracking-wider text-white/40">{centerLabel}</span>
        </div>
      )}
    </div>
  )
}
