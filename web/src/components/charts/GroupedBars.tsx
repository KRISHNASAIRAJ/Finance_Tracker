import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import { EASE_OUT_EXPO, tooltipStyle } from './chartShared'
import type { GroupedPoint } from './chartShared'

export function GroupedBars({
  data,
  height = 160,
  formatter,
}: {
  data: GroupedPoint[]
  height?: number
  formatter?: (v: number) => string
}) {
  const reduce = useReducedMotion()
  const [active, setActive] = useState<number | null>(null)
  const max = useMemo(
    () => Math.max(0, ...data.map((d) => Math.max(Math.abs(d.inflow), Math.abs(d.outflow)))),
    [data],
  )
  const barArea = Math.max(40, height - 26)
  const fmt = formatter ?? ((v: number) => v.toLocaleString('en-IN'))

  const bar = (value: number, color: string, delay: number, key: string) => {
    const pct = max > 0 && value > 0 ? Math.max(2.5, (value / max) * 100) : 0
    return (
      <motion.div
        key={key}
        className="flex-1 rounded-t-md"
        style={{ backgroundColor: color, transformOrigin: 'bottom', borderRadius: '5px 5px 2px 2px' }}
        initial={{ height: '0%' }}
        animate={{ height: `${pct}%` }}
        transition={reduce ? { duration: 0 } : { duration: 0.65, delay, ease: EASE_OUT_EXPO }}
      />
    )
  }

  return (
    <div>
      <div
        className="relative flex items-end gap-2"
        style={{ height: barArea }}
        onMouseLeave={() => setActive(null)}
      >
        {active !== null && data[active] && (
          <div
            className="chart-tip pointer-events-none absolute top-0 z-10 -translate-x-1/2 px-3 py-2"
            style={{
              ...tooltipStyle,
              left: `${Math.min(92, Math.max(8, ((active + 0.5) / data.length) * 100))}%`,
            }}
          >
            <p className="whitespace-nowrap text-[#8E8E96]">{data[active].label}</p>
            <p className="tnum whitespace-nowrap text-[#3EE6B0]">Inflow: {fmt(data[active].inflow)}</p>
            <p className="tnum whitespace-nowrap text-[#FF4D66]">Outflow: {fmt(data[active].outflow)}</p>
          </div>
        )}
        {data.map((d, i) => (
          <div
            key={`${d.label}-${i}`}
            className="flex h-full flex-1 items-end gap-1"
            onMouseEnter={() => setActive(i)}
          >
            {bar(d.inflow, active === i ? '#3EE6B0' : '#3EE6B0B3', reduce ? 0 : i * 0.06, 'in')}
            {bar(d.outflow, active === i ? '#FF4D66' : '#FF4D66B3', reduce ? 0 : i * 0.06 + 0.03, 'out')}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2 border-t border-[#1E1E22] pt-1.5">
        {data.map((d, i) => (
          <div key={`l-${i}`} className="flex-1 text-center text-[10px] text-[#8E8E96]">
            {d.label}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-center gap-5 text-[11px] text-[#8E8E96]">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#3EE6B0]" /> Inflow
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#FF4D66]" /> Outflow
        </span>
      </div>
    </div>
  )
}
