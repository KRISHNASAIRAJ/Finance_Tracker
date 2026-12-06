import { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import { EASE_OUT_EXPO, tooltipStyle } from './chartShared'
import type { SeriesPoint } from './chartShared'

export function TrendBars({
  data,
  color = '#9B8CFF',
  height = 160,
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
  const [active, setActive] = useState<number | null>(null)
  const max = useMemo(() => Math.max(0, ...data.map((d) => Math.abs(d.value))), [data])
  const labelStep = Math.max(1, Math.ceil(data.length / 8))
  const barArea = Math.max(40, height - 26)

  return (
    <div className="relative" style={{ height }}>
      {active !== null && data[active] && max > 0 && (
        <div
          className="chart-tip pointer-events-none absolute z-10 -translate-x-1/2 px-3 py-2"
          style={{
            ...tooltipStyle,
            top: 0,
            left: `${Math.min(94, Math.max(6, ((active + 0.5) / data.length) * 100))}%`,
          }}
        >
          <p className="whitespace-nowrap text-[#8E8E96]">{data[active].label}</p>
          <p className="tnum whitespace-nowrap font-semibold" style={{ color }}>
            {formatter ? formatter(data[active].value) : data[active].value.toLocaleString('en-IN')}
          </p>
        </div>
      )}
      <div className="flex items-end gap-1" style={{ height: barArea }} onMouseLeave={() => setActive(null)}>
        {data.map((d, i) => {
          const pct = max > 0 ? Math.max(d.value > 0 ? 2.5 : 0, (Math.abs(d.value) / max) * 100) : 0
          const delay = reduce ? 0 : Math.min(i * 0.035, 0.5)
          return (
            <div
              key={`${d.label}-${i}`}
              className="group relative flex h-full flex-1 items-end"
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              tabIndex={0}
              role="img"
              aria-label={`${d.label}: ${formatter ? formatter(d.value) : d.value}`}
            >
              <motion.div
                className="w-full rounded-t-md outline-none transition-[filter] group-focus-visible:ring-2 group-focus-visible:ring-[#9B8CFF]/50"
                style={{
                  backgroundColor: active === i ? color : `${color}B3`,
                  transformOrigin: 'bottom',
                  borderRadius: '6px 6px 2px 2px',
                }}
                initial={{ height: '0%' }}
                animate={{ height: `${pct}%` }}
                transition={reduce ? { duration: 0 } : { duration: 0.7, delay, ease: EASE_OUT_EXPO }}
              />
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 flex gap-1 border-t border-[#1E1E22] pt-1.5">
        {data.map((d, i) => (
          <div key={`l-${i}`} className="flex-1 text-center text-[10px] text-[#8E8E96]">
            {i % labelStep === 0 ? d.label : ''}
          </div>
        ))}
      </div>
    </div>
  )
}
