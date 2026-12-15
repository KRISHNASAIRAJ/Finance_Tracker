/**
 * Sidebar — Spendee-style synced-overview left nav, Meridian OxygenOS tokens.
 * Brand → primary modules → live Accounts mini-list (balances from Supabase,
 * so it mirrors the phone) → signed-in user footer. Dark only.
 */
import { motion } from 'framer-motion'
import { Link, NavLink } from 'react-router-dom'
import {
  Home,
  Wallet,
  Car,
  CheckSquare,
  TrendingUp,
  MoreHorizontal,
  UtensilsCrossed,
  Briefcase,
  BookOpen,
  Moon,
  ListChecks,
  Flag,
  Mic,
  LogOut,
  Plus,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useAuth } from '../../hooks/useAuth'
import { useBankAccounts } from '../../hooks/data/useBankAccounts'
import { paiseToRupeesCompact } from '../../lib/format'
import { BrandMark } from '../ui/BrandMark'
import { ThemeToggle } from '../ui/ThemeToggle'

const NAV_ITEMS = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/finance', icon: Wallet, label: 'Finance' },
  { to: '/garage', icon: Car, label: 'Garage' },
  { to: '/tasks', icon: CheckSquare, label: 'Tasks' },
  { to: '/wealth', icon: TrendingUp, label: 'Wealth' },
  { to: '/habits', icon: ListChecks, label: 'Habits' },
  { to: '/meals', icon: UtensilsCrossed, label: 'Meals' },
  { to: '/sleep', icon: Moon, label: 'Sleep' },
  { to: '/career', icon: Briefcase, label: 'Career' },
  { to: '/career/goals', icon: Flag, label: 'Career Goals' },
  { to: '/diary', icon: BookOpen, label: 'Diary' },
  { to: '/assistant', icon: Mic, label: 'Assistant' },
  { to: '/more', icon: MoreHorizontal, label: 'More' },
]

export function Sidebar() {
  const { user, signOut } = useAuth()
  const userId = user?.id ?? ''
  const { data: accounts } = useBankAccounts(userId)
  const total = (accounts ?? []).reduce((s, a) => s + (a.amount ?? 0), 0)

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-screen w-60 flex-col border-r border-line-soft bg-canvas/75 backdrop-blur-xl max-lg:hidden">
      {/* Brand */}
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-tile bg-text">
          <span className="text-xs font-bold text-ink">M</span>
          <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-canvas bg-mint" />
        </div>
        <div className="leading-tight">
          <span className="block text-[15px] font-medium tracking-tight text-text">Meridian</span>
          <span className="block text-[10px] uppercase tracking-[1.6px] text-text-faint">Life tracker</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.to} to={item.to} end={item.to === '/'}>
            {({ isActive }) => (
              <motion.span
                className={cn(
                  'relative flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive ? 'text-text' : 'text-text-dim hover:bg-raised hover:text-text'
                )}
                whileTap={{ scale: 0.97 }}
                transition={{ duration: 0.14 }}
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-active-pill"
                    className="absolute inset-0 rounded-2xl bg-raised"
                    transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  />
                )}
                <item.icon className="relative h-[18px] w-[18px]" strokeWidth={1.75} />
                <span className="relative">{item.label}</span>
                {item.to === '/assistant' && (
                  <span className="relative ml-auto rounded-full bg-violet/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-violet">
                    AI
                  </span>
                )}
              </motion.span>
            )}
          </NavLink>
        ))}

        {/* Accounts — Spendee-style live balances, synced from the phone */}
        <div className="mt-5 border-t border-line-soft px-3 pb-1 pt-4">
          <div className="flex items-center justify-between">
            <p className="app-label-sm">Accounts</p>
            <span className="text-xs font-semibold text-text tnum">{paiseToRupeesCompact(total)}</span>
          </div>
          <div className="mt-2 space-y-1">
            {(accounts ?? []).slice(0, 5).map((a) => (
              <Link
                key={a.id}
                to="/finance/accounts"
                className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] transition-colors hover:bg-raised"
              >
                <BrandMark name={a.title} kind="bank" size="sm" />
                <span className="min-w-0 flex-1 truncate text-text-dim">{a.title}</span>
                <span className="font-medium text-text tnum">{paiseToRupeesCompact(a.amount ?? 0)}</span>
              </Link>
            ))}
            {(accounts ?? []).length === 0 && (
              <p className="px-2 py-1 text-xs text-text-ghost">No accounts yet</p>
            )}
            <Link
              to="/finance/accounts"
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] text-text-dim transition-colors hover:bg-raised hover:text-text"
            >
              <Plus className="h-3.5 w-3.5" /> Add account
            </Link>
          </div>
        </div>
      </nav>

      {/* Footer — signed-in user */}
      <div className="border-t border-line-soft px-4 py-3">
        <div className="mb-3 px-1">
          <ThemeToggle compact />
        </div>
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet/15 text-xs font-semibold text-violet">
            {(user?.email ?? 'M').charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-text-dim">{user?.email}</span>
          <button
            onClick={() => void signOut()}
            className="rounded-lg p-1.5 text-text-faint transition-colors hover:bg-raised hover:text-text"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  )
}
