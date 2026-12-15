/**
 * Auth pages — Login, Signup, Forgot Password (Supabase email+password).
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { SEO } from '../../components/SEO'
import { MeridianLogo } from '../../components/ui/MeridianLogo'
import { KeyTeethMeter, LoginKeyOverlay, type LoginKeyPhase } from '../../components/auth/LoginKeyMorph'
import { remainingMorphMs } from '../../components/auth/loginKey'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
  /** Login key-morph phase; idle renders the plain layout unchanged. */
  phase?: LoginKeyPhase
  overlay?: ReactNode
}

function AuthLayout({ title, subtitle, children, phase = 'idle', overlay }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="auth-stage relative w-full max-w-sm fade-up" data-phase={phase}>
        <div className="auth-stage-inner">
          <div className="mb-8 flex flex-col items-center gap-4 text-center">
            <MeridianLogo size={72} />
            <div>
              <h1 className="text-xl font-bold text-white">{title}</h1>
              <p className="text-sm text-white/40">{subtitle}</p>
            </div>
          </div>
          {children}
        </div>
        {overlay}
      </div>
    </div>
  )
}

export function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<LoginKeyPhase>('idle')
  /* Guards state writes if the page unmounts mid-morph. */
  const runRef = useRef(0)
  useEffect(() => () => { runRef.current += 1 }, [])

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const goAfterSignIn = () => navigate(from, { replace: true })

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    const run = ++runRef.current

    /* Reduced motion: no morph at all — sign in straight through. */
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLoading(true)
      const res = await signIn(email, password)
      if (run !== runRef.current) return
      setLoading(false)
      if (res.error) {
        setError(res.error)
        return
      }
      goAfterSignIn()
      return
    }

    /* The key forms while Supabase answers; success is shown only after
       it confirms, held to a minimum display so the morph can complete. */
    setPhase('morph')
    setLoading(true)
    const started = Date.now()
    const res = await signIn(email, password)
    const owed = remainingMorphMs(Date.now() - started)
    if (owed > 0) await new Promise((resolve) => setTimeout(resolve, owed))
    if (run !== runRef.current) return

    if (res.error) {
      setPhase('wrong')
      await new Promise((resolve) => setTimeout(resolve, 450))
      if (run !== runRef.current) return
      setPhase('idle')
      setLoading(false)
      setError(res.error)
      setPassword('')
      return
    }
    setPhase('ready')
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your Meridian"
      phase={phase}
      overlay={(
        <LoginKeyOverlay
          phase={phase}
          email={email.trim()}
          onContinue={() => {
            setLoading(false)
            goAfterSignIn()
          }}
        />
      )}
    >
      <SEO
        title="Sign in"
        description="Sign in to Meridian — your personal life tracker for finance, habits, sleep, wealth, and notes."
        path="/login"
      />
      <form onSubmit={onSubmit} className="space-y-4">
        <KeyTeethMeter passwordLength={password.length} />
        <Input
          id="login-email"
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoComplete="email"
          disabled={phase !== 'idle'}
        />
        <Input
          id="login-password"
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          required
          autoComplete="current-password"
          disabled={phase !== 'idle'}
        />
        {error && <p className="text-sm text-red-soft">{error}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          Sign in
        </Button>
        <div className="flex items-center justify-between text-sm">
          <Link to="/signup" className="text-white/50 transition-colors hover:text-white">
            Create account
          </Link>
          <Link to="/forgot-password" className="text-white/50 transition-colors hover:text-white">
            Forgot password?
          </Link>
        </div>
      </form>
    </AuthLayout>
  )
}

export function SignupPage() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)
    const res = await signUp(email, password)
    setLoading(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setMessage('Account created! Check your email to confirm, then sign in.')
    setTimeout(() => navigate('/login'), 2500)
  }

  return (
    <AuthLayout title="Create account" subtitle="Same account as the mobile app">
      <SEO
        title="Create account"
        description="Create your Meridian account — one login for the mobile app and web tracker."
        path="/signup"
      />
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoComplete="email"
        />
        <Input
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 6 characters"
          required
          minLength={6}
          autoComplete="new-password"
        />
        {error && <p className="text-sm text-red-soft">{error}</p>}
        {message && <p className="text-sm text-mint">{message}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          Sign up
        </Button>
        <p className="text-center text-sm text-white/50">
          Already have an account?{' '}
          <Link to="/login" className="text-white transition-colors hover:text-white/80">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)
    const res = await resetPassword(email)
    setLoading(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setMessage('Password reset link sent — check your email.')
  }

  return (
    <AuthLayout title="Reset password" subtitle="We'll email you a reset link">
      <SEO
        title="Reset password"
        description="Reset your Meridian account password by email."
        path="/forgot-password"
        noIndex
      />
      <form onSubmit={onSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
        />
        {error && <p className="text-sm text-red-soft">{error}</p>}
        {message && <p className="text-sm text-mint">{message}</p>}
        <Button type="submit" className="w-full" loading={loading}>
          Send reset link
        </Button>
        <p className="text-center text-sm text-white/50">
          <Link to="/login" className="text-white transition-colors hover:text-white/80">
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  )
}