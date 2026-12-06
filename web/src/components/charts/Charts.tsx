/**
 * Chart wrappers — motion-designed per the LottieFiles motion-design skill
 * (Corporate/Premium instrument personality) + Remotion-style sequencing:
 *
 *  - Hero chart leads: area/line draws first (~1300ms ease-out expo),
 *    secondary charts follow ~150-250ms later.
 *  - Bars enter as a WAVE: 35ms stagger per bar, total cascade < 500ms,
 *    each bar decelerates into place (no overshoot — money stays calm).
 *  - Donut sweeps clockwise over 1000ms.
 *  - Tooltips are "light" elements: 120ms fade+scale settle (class chart-tip).
 *  - Numbers on the same card count up on the same ~800ms rhythm
 *    (see AnimatedNumber), so value and curve arrive together.
 *  - prefers-reduced-motion collapses every entrance to an instant state.
 *
 * Colors are the OxygenOS palette tokens (mobile/src/shared/theme/meridian.ts):
 * track #26262C, ink tooltip surface #1B1B20, mint #3EE6B0, red-soft #FF4D66.
 */
import { useId, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1]

const tooltipStyle: React.CSSProperties = {
  backgroundColor: '#1B1B20',
  border: '1px solid #26262C',
  borderRadius: '13px',
  fontSize: '12px',
  color: '#F2F2F4',
  boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
}

function AxisTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload?.length) return null
  return (
    <div style={tooltipStyle} className="chart-tip px-3 py-2">
      {label != null && String(label) !== '' && <p className="mb-1 text-[#8E8E96]">{label}</p>}
      {payload.map((p: any, i: number) => (
        <p key={i} className="tnum" style={{ color: p.color ?? p.payload?.fill ?? p.stroke }}>
          {p.name ? `${p.name}: ` : ''}
          {formatter ? formatter(p.value) : p.value.toLocaleString('en-IN')}
        </p>
      ))}
    </div>
  )
}

function PieTip({ active, payload, formatter }: any) {
  if (!active || !payload?.length) return null
  const p = payload[0]
  return (
    <div style={tooltipStyle} className="chart-tip px-3 py-2">
      <p className="tnum" style={{ color: p.payload?.fill }}>
        {p.name}: {formatter ? formatter(p.value) : p.value.toLocaleString('en-IN')}
      </p>
    </div>
  )
}

export interface SeriesPoint {
  label: string
  value: number
  [key: string]: unknown
}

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
          domain={['auto', 'auto']}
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

export interface GroupedPoint {
  label: string
  inflow: number
  outflow: number
}

/**
 * GroupedBars — Spendee-style cash-flow pairs (inflow mint vs outflow
 * red-soft) with a paired wave entrance: each weekly pair lands together,
 * pairs stagger 60ms apart.
 */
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
          domain={['auto', 'auto']}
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
