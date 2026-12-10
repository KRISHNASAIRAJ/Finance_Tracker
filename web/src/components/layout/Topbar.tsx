/**
 * Topbar — Spendee-style header: back + title, centered search (Ctrl+K
 * command palette that actually navigates), live sync status, and the
 * notification bell with a real due-count badge. (Add-transaction lives as
 * a floating button on the Finance screen only.)
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Bell, Cloud, CloudLightning, CloudRain, MapPin, Mic, Moon, Search, Snowflake, Sun } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useTasks } from '../../hooks/data/useTasks'
import { useFixedExpenses } from '../../hooks/data/useFixedExpenses'
import { useCreditCards } from '../../hooks/data/useCreditCards'
import { useEssentials } from '../../hooks/data/useLists'
import { usePeople } from '../../hooks/data/usePeopleHealth'
import { useOffers } from '../../hooks/data/useOffers'
import { buildNotices, countUnreadNotices } from '../../lib/notifications'
import { useWeather } from '../../hooks/useWeather'
import { formatTemp, type WeatherFailure, type WeatherIcon, type WeatherNow } from '../../lib/weather'
import { loadReadIds, NOTIFICATIONS_READ_EVENT } from '../../lib/notificationsRead'
import type { SyncStatus } from '../../hooks/useRealtimeSync'
import { cn } from '../../lib/utils'

const TOP_LEVEL = new Set([
  '/', '/finance', '/garage', '/tasks', '/wealth', '/meals', '/sleep', '/career', '/diary', '/more',
  '/habits', '/assistant', '/notifications',
])

export const COMMAND_PAGES: Array<{ label: string; to: string; hint: string }> = [
  { label: 'Home overview', to: '/', hint: 'Dashboard' },
  { label: 'Finance', to: '/finance', hint: 'Overview' },
  { label: 'All transactions', to: '/finance/transactions', hint: 'Finance' },
  { label: 'Add transaction', to: '/finance/transactions/new', hint: 'Quick add' },
  { label: 'Bank accounts', to: '/finance/accounts', hint: 'Finance' },
  { label: 'Credit cards', to: '/finance/cards', hint: 'Finance' },
  { label: 'Lent & borrowed', to: '/finance/lent', hint: 'Finance' },
  { label: 'Fixed expenses', to: '/finance/fixed', hint: 'Finance' },
  { label: 'Monthly spend', to: '/finance/monthly', hint: 'Finance' },
  { label: 'Cash-flow forecast', to: '/finance/cashflow', hint: 'Finance' },
  { label: 'Weekly review', to: '/finance/weekly-review', hint: 'Finance' },
  { label: 'Finance reports', to: '/finance/reports', hint: 'Finance' },
  { label: 'Garage', to: '/garage', hint: 'Vehicles' },
  { label: 'Fuel fills', to: '/garage/fuel', hint: 'Garage' },
  { label: 'Maintenance', to: '/garage/maintenance', hint: 'Garage' },
  { label: 'Garage reports', to: '/garage/reports', hint: 'Garage' },
  { label: 'Tasks', to: '/tasks', hint: 'Today & upcoming' },
  { label: 'Add task', to: '/tasks/new', hint: 'Quick add' },
  { label: 'Wealth', to: '/wealth', hint: 'Investments' },
  { label: 'Holdings', to: '/wealth/holdings', hint: 'Wealth' },
  { label: 'Investment goals', to: '/wealth/goals', hint: 'Wealth' },
  { label: 'Loans & FDs', to: '/wealth/loans', hint: 'Wealth' },
  { label: 'Portfolio history', to: '/wealth/history', hint: 'Wealth' },
  { label: 'AI recommendations', to: '/wealth/ai', hint: 'Wealth' },
  { label: 'IPOs', to: '/wealth/ipos', hint: 'Wealth' },
  { label: 'Habits', to: '/habits', hint: 'Daily tracker' },
  { label: 'Sleep', to: '/sleep', hint: 'Nights & trends' },
  { label: 'Meals', to: '/meals', hint: 'Food log' },
  { label: 'Meal chat & quick meals', to: '/meals/chat', hint: 'Meals' },
  { label: 'Meal planner', to: '/meals/planner', hint: 'Meals' },
  { label: 'Weight', to: '/meals/weight', hint: 'Meals' },
  { label: 'Career', to: '/career', hint: 'Events timeline' },
  { label: 'Career goals', to: '/career/goals', hint: 'Roadmap' },
  { label: 'Diary', to: '/diary', hint: 'Weekly reflection' },
  { label: 'AI Assistant', to: '/assistant', hint: 'Voice & text' },
  { label: 'Notifications', to: '/notifications', hint: 'Needs attention' },
  { label: 'Routine essentials', to: '/more/essentials', hint: 'Personal' },
  { label: 'Buy list', to: '/more/buy-list', hint: 'Personal' },
  { label: 'Grocery list', to: '/more/grocery-list', hint: 'Personal' },
  { label: 'People', to: '/more/people', hint: 'Keep in touch' },
  { label: 'Medications', to: '/more/medications', hint: 'Pill reminders' },
  { label: 'Occipital care', to: '/more/occipital-care', hint: 'Health' },
  { label: 'Notes', to: '/more/notes', hint: 'Personal' },
  { label: 'Goals 2026', to: '/more/goals', hint: 'Personal' },
  { label: 'Recipes', to: '/more/recipes', hint: 'Personal' },
  { label: 'Diet viewer', to: '/more/diet', hint: 'Personal' },
  { label: 'Offers', to: '/more/offers', hint: 'Personal' },
  { label: 'Combined report', to: '/more/report', hint: 'Reports' },
  { label: 'Daily report', to: '/more/daily-report', hint: 'Reports' },
  { label: 'More', to: '/more', hint: 'All modules' },
]

function SyncPill({ status }: { status: SyncStatus }) {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  if (!online) {
    return (
      <span className="hidden items-center gap-1.5 rounded-full bg-[#2E1215] px-2.5 py-1 text-[11px] font-medium text-[#FF7A7A] sm:inline-flex">
        <span className="h-1.5 w-1.5 rounded-full bg-[#FF7A7A]" /> Offline
      </span>
    )
  }
  if (status === 'live') {
    return (
      <span className="hidden items-center gap-1.5 rounded-full bg-[#0C2620] px-2.5 py-1 text-[11px] font-medium text-[#5BE49B] sm:inline-flex" title="Realtime sync with the mobile app is connected">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#5BE49B]" /> Synced live
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="hidden items-center gap-1.5 rounded-full bg-[#2E2410] px-2.5 py-1 text-[11px] font-medium text-[#F6C462] sm:inline-flex">
        <span className="h-1.5 w-1.5 rounded-full bg-[#F6C462]" /> Reconnecting…
      </span>
    )
  }
  return (
    <span className="hidden items-center gap-1.5 rounded-full bg-raised px-2.5 py-1 text-[11px] font-medium text-[#A6A8B1] sm:inline-flex">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#A6A8B1]" /> Connecting…
    </span>
  )
}

function OdometerNumber({ value }: { value: number }) {
  const reduce = useReducedMotion()
  if (reduce) return <>{value}</>
  const digits = String(value).split('')
  return (
    <span className="inline-flex h-5 items-center overflow-hidden" aria-label={String(value)} role="img">
      {digits.map((d, i) => (
        <span key={i} className="relative h-5 w-[1ch] overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={d}
              initial={{ y: 11, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -11, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34 }}
              className="absolute inset-0 flex items-center justify-center"
            >
              {d}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

const WEATHER_FAILURE_HINT: Record<WeatherFailure, string> = {
  'permission-denied': 'Location is off for this site — click to allow it for live weather',
  'location-off': 'Location services are off — click to retry weather',
  'no-location': "Couldn't get your location — click to retry weather",
  'network-error': "Couldn't reach the weather service — click to retry",
  'no-data': 'Click to load live weather for your location',
}

function weatherIconFor(weather: WeatherNow | null): typeof Sun {
  if (!weather) return MapPin
  const icon: WeatherIcon = weather.icon
  if (icon === 'sun') return weather.isDay ? Sun : Moon
  if (icon === 'rain') return CloudRain
  if (icon === 'snow') return Snowflake
  if (icon === 'storm') return CloudLightning
  return Cloud
}

/**
 * Live-weather chip (browser location + Open-Meteo, same free APIs as the
 * mobile app). Updates on the 15-minute cadence, on tab visibility, and
 * when the device moves area; clicking refreshes / asks for location.
 */
function WeatherChip() {
  const { weather, failure, refresh } = useWeather()
  const Icon = weatherIconFor(weather)
  const title = weather
    ? `${weather.condition} · feels ${formatTemp(weather.feelsLikeC)}${weather.placeName ? ` · ${weather.placeName}` : ''} — click to refresh`
    : failure
      ? WEATHER_FAILURE_HINT[failure]
      : 'Live weather for your location'
  return (
    <button
      onClick={() => void refresh()}
      title={title}
      aria-label="Weather — click to refresh"
      className="hidden h-10 items-center gap-1.5 rounded-full bg-white/5 px-3 text-xs font-medium text-[#C9CAD4] transition-colors hover:bg-white/10 hover:text-white sm:flex"
    >
      <Icon className="h-4 w-4 shrink-0" />
      {weather ? (
        <>
          <span className="tnum">{formatTemp(weather.tempC)}</span>
          {weather.placeName && (
            <span className="hidden max-w-[90px] truncate text-white/50 lg:inline">
              {weather.placeName}
            </span>
          )}
        </>
      ) : (
        <span>{failure === 'permission-denied' ? 'Enable location' : 'Weather'}</span>
      )}
    </button>
  )
}

export function Topbar({ title, syncStatus = 'connecting' }: { title?: string; syncStatus?: SyncStatus }) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const location = useLocation()
  const navigate = useNavigate()
  const [paletteOpen, setPaletteOpen] = useState(false)

  const { data: tasks } = useTasks(userId)
  const { data: fixed } = useFixedExpenses(userId)
  const { data: cards } = useCreditCards(userId)
  const { data: essentials } = useEssentials(userId)
  const { data: people } = usePeople(userId)
  const { data: offers } = useOffers(userId)

  // Bell badge = due tasks that are still UNREAD in the inbox (shared read
  // state in lib/notificationsRead; updates live via event + storage).
  const [readIds, setReadIds] = useState<Set<string>>(loadReadIds)
  useEffect(() => {
    const refresh = () => setReadIds(loadReadIds())
    window.addEventListener(NOTIFICATIONS_READ_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  // Bell badge = UNREAD notices (shared derivation with the inbox page:
  // tasks, bills, cards, essentials, people, offers — not tasks only).
  const dueCount = useMemo(
    () =>
      countUnreadNotices(
        buildNotices({ tasks, fixed, cards, essentials, people, offers }),
        readIds,
      ),
    [tasks, fixed, cards, essentials, people, offers, readIds],
  )

  const isSubPage = !TOP_LEVEL.has(location.pathname)

  const goBack = () => {
    if (window.history.length > 1) {
      navigate(-1)
    } else {
      const seg = location.pathname.split('/').filter(Boolean)
      navigate(seg.length > 1 ? `/${seg[0]}` : '/')
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <header className="sticky top-0 z-30 border-b border-line-soft bg-canvas/70 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-2">
          {isSubPage && (
            <motion.button
              onClick={goBack}
              whileTap={{ scale: 0.88 }}
              transition={{ duration: 0.14 }}
              className="rounded-full p-2 text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#F2F2F4]"
              title="Go back"
              aria-label="Go back"
            >
              <ArrowLeft className="h-5 w-5" />
            </motion.button>
          )}
          <h1 className="truncate text-[17px] font-medium tracking-tight text-[#F2F2F4]">{title ?? 'Dashboard'}</h1>
          <SyncPill status={syncStatus} />
        </div>

        <div className="flex flex-1 items-center justify-end gap-2 sm:gap-3">
          <button
            onClick={() => setPaletteOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#F2F2F4] md:hidden"
            aria-label="Search pages"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            onClick={() => setPaletteOpen(true)}
            className="hidden h-10 w-full max-w-sm items-center gap-2 rounded-full border border-line-soft bg-card px-4 text-sm text-[#6E6E76] transition-colors hover:border-checkbox hover:text-[#8E8E96] md:flex"
            aria-label="Search pages"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="flex-1 text-left">Search or jump to…</span>
            <kbd className="rounded-md bg-raised px-1.5 py-0.5 text-[10px] font-medium text-[#8E8E96]">Ctrl K</kbd>
          </button>

          <WeatherChip />

          <Link
            to="/assistant"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#9B8CFF]/15 text-[#9B8CFF] transition-colors hover:bg-[#9B8CFF]/25"
            title="AI Assistant"
            aria-label="Open AI assistant"
          >
            <Mic className="h-[18px] w-[18px]" />
          </Link>

          <Link
            to="/notifications"
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#F2F2F4]"
            title="Notifications — needs attention"
            aria-label="Notifications"
          >
            <Bell className="h-5 w-5" strokeWidth={1.75} />
            {dueCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#EB0028] px-1 text-[10px] font-bold text-white tnum">
                <OdometerNumber value={dueCount} />
              </span>
            )}
          </Link>

        </div>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </header>
  )
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return COMMAND_PAGES
    return COMMAND_PAGES.filter((p) => p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q))
  }, [query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      const t = window.setTimeout(() => inputRef.current?.focus(), 60)
      return () => window.clearTimeout(t)
    }
  }, [open])

  const go = (to: string) => {
    onClose()
    navigate(to)
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
          <motion.div
            className="absolute inset-0 bg-black/70"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-label="Search pages"
            className="glass-card relative w-full max-w-lg overflow-hidden rounded-card border border-line-soft shadow-2xl"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center gap-2.5 border-b border-line-soft px-4">
              <Search className="h-4 w-4 text-[#6E6E76]" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setIndex(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    setIndex((i) => Math.min(i + 1, results.length - 1))
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    setIndex((i) => Math.max(i - 1, 0))
                  } else if (e.key === 'Enter' && results[index]) {
                    go(results[index].to)
                  } else if (e.key === 'Escape') {
                    onClose()
                  }
                }}
                placeholder="Search pages, actions…"
                className="h-12 flex-1 bg-transparent text-sm text-[#F2F2F4] outline-none placeholder:text-[#55555C]"
              />
              <kbd className="rounded-md bg-raised px-1.5 py-0.5 text-[10px] text-[#8E8E96]">ESC</kbd>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-2">
              {results.length === 0 && (
                <p className="px-3 py-8 text-center text-sm text-[#6E6E76]">No matches for “{query}”</p>
              )}
              {results.map((p, i) => (
                <button
                  key={p.to + p.label}
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => go(p.to)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors',
                    i === index ? 'bg-raised text-[#F2F2F4]' : 'text-[#8E8E96]',
                  )}
                >
                  <span className="font-medium">{p.label}</span>
                  <span className="text-[11px] uppercase tracking-wider text-[#55555C]">{p.hint}</span>
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
