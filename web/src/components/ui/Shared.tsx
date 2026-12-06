import { cn } from '../../lib/utils'
import { AnimatedNumber } from '../motion/shared'
import type { ReactNode } from 'react'

export function Badge({
  children,
  className,
  color,
}: {
  children: ReactNode
  className?: string
  color?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-tag px-2.5 py-0.5 text-[11px] font-medium',
        !color && 'bg-white/10 text-white/70',
        className
      )}
      style={
        color
          ? { backgroundColor: `${color}1a`, color }
          : undefined
      }
    >
      {children}
    </span>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon?: React.ComponentType<{ className?: string }>
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      {Icon && <Icon className="mb-4 h-10 w-10 text-white/15" />}
      <p className="text-base font-medium text-white/60">{title}</p>
      {subtitle && <p className="mt-1.5 text-sm text-white/35">{subtitle}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  change,
  changeLabel,
  color,
  compact,
  format,
}: {
  label: string
  value: number | string
  change?: string
  changeLabel?: string
  color?: string
  compact?: boolean
  format?: (n: number) => string
}) {
  const valueCls = cn(
    'mt-1.5 font-medium tracking-tight text-white tnum',
    compact ? 'text-2xl' : 'text-[28px]'
  )
  return (
    <div
      className={cn('glass-card rounded-card border border-line-soft transition-transform duration-200 hover:-translate-y-0.5', compact ? 'p-4' : 'p-5')}
      onMouseMove={(e) => {
        const el = e.currentTarget
        const rect = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - rect.left}px`)
        el.style.setProperty('--my', `${e.clientY - rect.top}px`)
      }}
    >
      <p className="app-label">{label}</p>
      {typeof value === 'number' ? (
        <AnimatedNumber
          value={value}
          format={format ?? ((n) => n.toLocaleString('en-IN'))}
          className={valueCls}
          style={color ? { color } : undefined}
        />
      ) : (
        <p className={valueCls} style={color ? { color } : undefined}>
          {value}
        </p>
      )}
      {(change || changeLabel) && (
        <p className="mt-1 text-xs text-white/40">
          {change && (
            <span className={change.startsWith('+') ? 'text-[#3EE6B0]' : change.startsWith('-') ? 'text-[#FF4D66]' : undefined}>
              {change}
            </span>
          )}
          {changeLabel && <span>{change ? ' · ' : ''}{changeLabel}</span>}
        </p>
      )}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn('animate-pulse rounded-2xl bg-raised', className)} />
  )
}

/** OxygenOS icon tile — tinted rounded square used across module cards. */
export function IconTile({
  children,
  color = '#9B8CFF',
  className,
}: {
  children: ReactNode
  color?: string
  className?: string
}) {
  return (
    <span
      className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-tile', className)}
      style={{ backgroundColor: `${color}1F`, color }}
    >
      {children}
    </span>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
  eyebrow,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  /** Small caps kicker above the title (Bartenderfy editorial hierarchy). */
  eyebrow?: string
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1.5 text-[#9B8CFF]">{eyebrow}</p>}
        <h1 className="text-[28px] font-medium leading-tight tracking-tight text-[#F2F2F4]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#8E8E96]">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  )
}

export function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
    </div>
  )
}