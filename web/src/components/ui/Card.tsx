import { cn } from '../../lib/utils'
import { motion, useReducedMotion } from 'framer-motion'
import type { MouseEvent, ReactNode } from 'react'

/**
 * Card — OxygenOS glass surface. Every card lifts 3px on hover (primary
 * motion, ease-out-expo via framer) while the glass sheen follows the
 * cursor and the shadow deepens a beat later (secondary motion, CSS).
 * Pass `hover={false}` to opt a card out of the lift.
 */
export function Card({
  children,
  className,
  onClick,
  hover,
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
  hover?: boolean
}) {
  const reduce = useReducedMotion()
  const interactive = Boolean(onClick)
  const lift = hover !== false && !reduce

  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = e.currentTarget
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`)
    el.style.setProperty('--my', `${e.clientY - rect.top}px`)
  }

  return (
    <motion.div
      onClick={onClick}
      onMouseMove={onMouseMove}
      className={cn(
        'glass-card rounded-card border border-line-soft',
        interactive && 'cursor-pointer',
        className
      )}
      whileHover={lift ? { y: -3 } : undefined}
      whileTap={interactive ? { scale: 0.99 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
    >
      {children}
    </motion.div>
  )
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-5 pt-5', className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-white/50">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('px-5 py-4', className)}>{children}</div>
}
