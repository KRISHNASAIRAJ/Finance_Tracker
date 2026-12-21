/**
 * Shared motion primitives — one easing curve, one stagger rhythm.
 */
import { motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { useEffect, useRef, type CSSProperties } from 'react'
import type { Variants } from 'framer-motion'

/**
 * Brand motion identity (motion-design-skill): ONE signature easing —
 * ease-out-expo [0.22, 1, 0.36, 1], the MD3 "emphasized decelerate" — with a
 * 3-step duration palette: press 140ms · card rise 300ms (page) / 600ms
 * (hero) · chart draw 1200-1300ms. Overshoot ≈ 0% (instrument personality;
 * springs elsewhere settle within ~3%). Stagger budgets stay under 500ms.
 */
export const easeOut: [number, number, number, number] = [0.22, 1, 0.36, 1]

export const staggerContainer = (stagger = 0.06, delayChildren = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: stagger, delayChildren } },
})

export const riseItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: easeOut } },
}

/**
 * Physics drop-in (year-wrapped style): the card falls from above with a
 * slight tilt and a spring overshoot before settling. Use sparingly — one
 * hero element per screen, not whole grids.
 */
export const dropItem: Variants = {
  hidden: { opacity: 0, y: -28, rotate: -2, scale: 0.96 },
  show: {
    opacity: 1,
    y: 0,
    rotate: 0,
    scale: 1,
    transition: { type: 'spring', stiffness: 260, damping: 17, mass: 0.9 },
  },
}

/**
 * Blur-reveal (showcase-reel style): text un-blurs and rises into focus.
 * Framer animates the CSS filter; disabled under reduced motion by framer.
 */
export const blurItem: Variants = {
  hidden: { opacity: 0, y: 10, filter: 'blur(8px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.5, ease: easeOut } },
}

/**
 * AuroraBackdrop — slowly morphing gradient orbs behind hero content.
 * Purely decorative; the drift animation is CSS (.aurora-blob in index.css)
 * and is switched off under prefers-reduced-motion.
 */
export function AuroraBackdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className ?? ''}`}
    >
      <span
        className="aurora-blob"
        style={{
          width: 420,
          height: 420,
          top: -160,
          left: -80,
          background: 'radial-gradient(circle, rgba(124,108,255,0.34) 0%, transparent 70%)',
        }}
      />
      <span
        className="aurora-blob"
        style={{
          width: 360,
          height: 360,
          top: -80,
          right: -100,
          background: 'radial-gradient(circle, rgba(45,212,191,0.26) 0%, transparent 70%)',
          animationDelay: '-6s',
          animationDuration: '19s',
        }}
      />
      <span
        className="aurora-blob"
        style={{
          width: 300,
          height: 300,
          top: 180,
          left: '38%',
          background: 'radial-gradient(circle, rgba(255,158,100,0.20) 0%, transparent 70%)',
          animationDelay: '-11s',
          animationDuration: '23s',
        }}
      />
    </div>
  )
}

/** Wave stagger for bar/data visualizations: 35ms per item, capped < 500ms total. */
export const barDelay = (index: number) => Math.min(index * 0.035, 0.5)

/**
 * Count-up number that springs to its target when scrolled into view.
 * Respects prefers-reduced-motion by jumping straight to the value.
 */
export function AnimatedNumber({
  value,
  format,
  className,
  style,
}: {
  value: number
  format?: (n: number) => string
  className?: string
  style?: CSSProperties
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const inView = useInView(ref, { once: true, margin: '-32px' })
  const raw = useMotionValue(0)
  // Settles in ~700-800ms with no visible overshoot, synced to the chart
  // sweep beside it (motion-design: secondary layer lands with the primary).
  const spring = useSpring(raw, { damping: 30, stiffness: 120, restDelta: 0.4 })
  const text = useTransform(spring, (v) => (format ?? ((n: number) => n.toLocaleString('en-IN')))(Math.round(v)))

  useEffect(() => {
    if (!inView) return
    if (reduce) raw.jump(value)
    else raw.set(value)
  }, [inView, value, reduce, raw])

  return (
    <motion.span ref={ref} className={className} style={style}>
      {text}
    </motion.span>
  )
}
