import { useCallback, useRef, type CSSProperties } from 'react'
import { cn } from '../../lib/utils'
import { useThemeMode } from '../../lib/theme'

/**
 * ThemeToggle — the Appearance switch (More page + sidebar footer), styled
 * as the Ink Switch from guanmo-ai's UI Moments (MIT): ink floods the
 * track, the knob springs across with a squash, its centre dot vanishes,
 * and droplets splash on turn-on. ON = light (guanmo widget design);
 * OFF = the original dark design. Web flips instantly via CSS variables
 * (see lib/theme.ts). Motion is skipped under prefers-reduced-motion.
 *
 * Copyright (c) 2026 guanmo-ai — MIT License.
 */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useThemeMode()
  const light = mode === 'light'
  const knobRef = useRef<HTMLSpanElement>(null)
  const splashRef = useRef<HTMLSpanElement>(null)

  const playMotion = useCallback((turningOn: boolean) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const knob = knobRef.current
    knob?.animate(
      [
        { scale: '1 1' },
        { scale: '1.3 .84', offset: 0.32 },
        { scale: '.94 1.06', offset: 0.68 },
        { scale: '1 1' },
      ],
      { duration: 520, easing: 'cubic-bezier(.3,.7,.4,1)' }
    )
    if (turningOn) {
      splashRef.current?.querySelectorAll<HTMLElement>('i').forEach((drop, index) => {
        const angle = ((-60 + index * 60) * Math.PI) / 180
        const x = Math.cos(angle) * (22 + index * 4)
        const y = Math.sin(angle) * 14
        drop.animate(
          [
            { opacity: 1, transform: 'translate(0, 0) scale(1)' },
            { opacity: 1, transform: `translate(${x}px, ${y}px) scale(.9)`, offset: 0.55 },
            { opacity: 0, transform: `translate(${x * 1.25}px, ${y * 1.25}px) scale(0)` },
          ],
          { duration: 460, delay: 40 + index * 30, easing: 'cubic-bezier(.2,.8,.3,1)' }
        )
      })
    }
  }, [])

  const handleClick = () => {
    playMotion(!light)
    setMode(light ? 'dark' : 'light')
  }

  return (
    <span className={cn('flex items-center gap-3', compact ? '' : 'w-full')}>
      <button
        type="button"
        role="switch"
        aria-checked={light}
        aria-label="Light mode"
        onClick={handleClick}
        className="ink-switch"
        style={{ '--inkw': compact ? '52px' : '64px' } as CSSProperties}
      >
        <span className="ink-switch-fill" aria-hidden="true" />
        <span className="ink-switch-splash" aria-hidden="true" ref={splashRef}>
          <i />
          <i />
          <i />
        </span>
        <span className="ink-switch-knob" aria-hidden="true" ref={knobRef} />
      </button>
      {!compact && (
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-medium text-text">Light mode</span>
          <span className="block text-xs text-text-dim">
            {light ? 'New widget design' : 'Original dark design'}
          </span>
        </span>
      )}
    </span>
  )
}
