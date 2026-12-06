export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1]

export const tooltipStyle: React.CSSProperties = {
  backgroundColor: '#1B1B20',
  border: '1px solid #26262C',
  borderRadius: '13px',
  fontSize: '12px',
  color: '#F2F2F4',
  boxShadow: '0 12px 32px rgba(0,0,0,0.5)',
}

export function AxisTooltip({ active, payload, label, formatter }: any) {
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

export function PieTip({ active, payload, formatter }: any) {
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
