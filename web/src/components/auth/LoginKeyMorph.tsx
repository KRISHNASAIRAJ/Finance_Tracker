/**
 * LoginKeyMorph — the sign-in key animation (web).
 *
 * Adapted from the approved preview of @seanaiux's "verification code that
 * transforms into a 3D key": on submit the form dissolves into particles,
 * the particles converge into a metal key that rotates upright while the
 * Supabase sign-in runs, then settles into the "key is ready" state. A
 * wrong password wobbles the key and hands the form back.
 *
 * Colours are the OxygenOS palette shipped in the app (opDark/mcDark):
 * canvas #0A0A0C, violet #9B8CFF, mint #3EE6B0, red #EB0028 (logo only).
 * All motion is transform/opacity; reduced-motion users never enter the
 * morph phase (the caller goes straight through), and the CSS block in
 * index.css crossfades only.
 */
import { useEffect, useId, useRef } from 'react'
import { KEY_TEETH, keyTeethFilled } from './loginKey'

export type LoginKeyPhase = 'idle' | 'morph' | 'wrong' | 'ready'

const PARTICLE_COLORS = ['#F2F2F4', '#9B8CFF', '#B9C0CF', '#3EE6B0']

/**
 * The little key under the subtitle: each password character cuts one more
 * tooth (capped at KEY_TEETH), turning mint when the key is complete.
 * Progress affordance only — the password is never encoded into the key art.
 */
export function KeyTeethMeter({ passwordLength }: { passwordLength: number }) {
  const filled = keyTeethFilled(passwordLength)
  const complete = filled === KEY_TEETH
  const teeth = [
    { x: 38, h: 11 }, { x: 52, h: 13 }, { x: 66, h: 10 },
    { x: 80, h: 13 }, { x: 94, h: 11 }, { x: 108, h: 13 },
  ]
  return (
    <div className={`login-teeth${complete ? ' is-complete' : ''}`} aria-hidden="true">
      <svg width="132" height="30" viewBox="0 0 132 30">
        <circle cx="13" cy="12" r="8" fill="none" stroke="#3A3A42" strokeWidth="2.5" />
        <rect x="19" y="10" width="86" height="4.5" rx="2" fill="#3A3A42" />
        {teeth.map((t, i) => (
          <rect
            key={t.x}
            className={`login-tooth${i < filled ? ' is-filled' : ''}`}
            x={t.x} y="13" width="7" height={t.h} rx="1.5"
          />
        ))}
      </svg>
      <span className={`login-teeth-count mono${complete ? ' is-done' : ''}`}>
        {filled}/{KEY_TEETH}
      </span>
    </div>
  )
}

interface Particle {
  x: number; y: number; bx: number; by: number; tx: number; ty: number
  born: number; life: number; r: number; alpha: number; color: string
  swirl: number; phase: number
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export function LoginKeyOverlay({
  phase,
  email,
  onContinue,
}: {
  phase: LoginKeyPhase
  email: string
  onContinue: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const metalId = `loginKeyMetal${uid}`
  const bladeId = `loginKeyBlade${uid}`

  useEffect(() => {
    if (phase === 'ready') continueRef.current?.focus()
  }, [phase])

  /* Particle burst + convergence, spawned when the morph starts. */
  useEffect(() => {
    if (phase !== 'morph') return
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const sizeCanvas = () => {
      canvas.width = container.clientWidth * dpr
      canvas.height = container.clientHeight * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    sizeCanvas()
    const observer = new ResizeObserver(sizeCanvas)
    observer.observe(container)

    const cRect = container.getBoundingClientRect()
    const rel = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { x: r.left - cRect.left, y: r.top - cRect.top, w: r.width, h: r.height }
    }
    const fieldEls = ['login-email', 'login-password']
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)
    const origins = fieldEls.length > 0
      ? fieldEls.map(rel)
      : [{ x: cRect.width / 2, y: cRect.height / 2, w: 0, h: 0 }]

    const cx = cRect.width / 2
    const keyTop = 8
    const keyH = 196
    const now = performance.now()
    const particles: Particle[] = []
    for (let i = 0; i < 110; i++) {
      const inBlade = Math.random() < 0.55
      const tx = inBlade
        ? cx - 8 + Math.random() * 26
        : cx - 26 + Math.random() * 52
      const ty = inBlade
        ? keyTop + Math.random() * keyH * 0.56
        : keyTop + keyH * (0.6 + Math.random() * 0.36)
      const o = origins[i % origins.length]
      const ox = o.x + Math.random() * o.w
      const oy = o.y + o.h * (0.3 + Math.random() * 0.4)
      const ang = Math.random() * Math.PI * 2
      const dist = 26 + Math.random() * 70
      particles.push({
        x: ox, y: oy,
        bx: ox + Math.cos(ang) * dist, by: oy + Math.sin(ang) * dist * 0.7,
        tx, ty,
        born: now + Math.random() * 120, life: 1150 + Math.random() * 350,
        r: 1 + Math.random() * 2.1, alpha: 0.55 + Math.random() * 0.45,
        color: PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)],
        swirl: 14 + Math.random() * 30, phase: Math.random() * Math.PI * 2,
      })
    }

    let raf = 0
    const loop = (t: number) => {
      ctx.clearRect(0, 0, container.clientWidth, container.clientHeight)
      for (const p of particles) {
        const k = Math.min(Math.max((t - p.born) / p.life, 0), 1)
        if (k <= 0) continue
        let x: number, y: number, a: number
        if (k < 0.32) {
          const e = easeOut(k / 0.32)
          x = p.x + (p.bx - p.x) * e
          y = p.y + (p.by - p.y) * e
          a = p.alpha
        } else {
          const e = easeInOut((k - 0.32) / 0.68)
          const sw = Math.sin(e * Math.PI) * p.swirl
          x = p.bx + (p.tx - p.bx) * e + Math.cos(p.phase) * sw
          y = p.by + (p.ty - p.by) * e + Math.sin(p.phase) * sw * 0.6
          a = p.alpha * (1 - Math.max(0, (e - 0.82) / 0.18))
        }
        ctx.globalAlpha = Math.max(a, 0)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.arc(x, y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      if (performance.now() - now < 1800) raf = requestAnimationFrame(loop)
      else ctx.clearRect(0, 0, container.clientWidth, container.clientHeight)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      ctx.clearRect(0, 0, container.clientWidth, container.clientHeight)
    }
  }, [phase])

  return (
    <div ref={containerRef} className="login-key-overlay" aria-hidden={phase === 'idle'}>
      <canvas ref={canvasRef} className="login-key-canvas" />
      <div className={`login-key-wrap${phase === 'wrong' ? ' is-wrong' : ''}`}>
        <div className="login-key-float">
          <svg width="104" height="177" viewBox="0 0 200 340" role="img" aria-label="Your access key">
            <defs>
              <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#FFFFFF" />
                <stop offset="0.32" stopColor="#C9CEDA" />
                <stop offset="0.55" stopColor="#878FA3" />
                <stop offset="0.78" stopColor="#E9ECF3" />
                <stop offset="1" stopColor="#A6AEC0" />
              </linearGradient>
              <linearGradient id={bladeId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#F4F6FA" />
                <stop offset="0.5" stopColor="#B9C0CF" />
                <stop offset="1" stopColor="#7E8698" />
              </linearGradient>
            </defs>
            <path
              fill={`url(#${metalId})`}
              fillRule="evenodd"
              stroke="#5F6779"
              strokeWidth="1.4"
              d="M84 202 V26 a8 8 0 0 1 8 -8 h16 a8 8 0 0 1 8 8 v11 l22 8 v15 h-22 v20 h22 v15 h-22 v20 h22 v15 h-22 v20 h22 v15 h-22 v28 h-32 Z
                 M52 226 a24 24 0 0 1 24-24 h48 a24 24 0 0 1 24 24 v78 a24 24 0 0 1-24 24 h-48 a24 24 0 0 1-24-24 z"
            />
            <path fill={`url(#${bladeId})`} d="M87 26 h7 v170 h-7 z" opacity="0.6" />
            <rect x="80" y="264" width="40" height="13" rx="6.5" fill="#3C414E" />
            <text x="100" y="250" textAnchor="middle" fontSize="13" fontWeight="700" letterSpacing="3.5" fill="#4A5060" opacity="0.75">
              MERIDIAN
            </text>
          </svg>
        </div>
      </div>
      <p className="login-key-processing">Processing…</p>
      <div className="login-key-ready">
        <p className="login-key-eyebrow">Access granted</p>
        <h2 className="login-key-title">Your key is ready</h2>
        <p className="login-key-sub">Signed in as {email}</p>
        <span className="login-key-pill">
          <span className="login-key-dot" />
          Session active
        </span>
        <button
          ref={continueRef}
          type="button"
          className="login-key-continue"
          onClick={onContinue}
        >
          Continue
        </button>
      </div>
    </div>
  )
}
