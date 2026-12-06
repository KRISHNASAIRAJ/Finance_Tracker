/**
 * AppShell — Spendee-style synced-overview layout: fixed sidebar (lg),
 * sticky topbar, centered content, floating bottom nav on mobile.
 * Owns the realtime subscription and surfaces its live status in Topbar.
 */
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { BottomNav } from './BottomNav'
import { FinanceQuickActions } from './FinanceQuickActions'
import { useAuth } from '../../hooks/useAuth'
import { useRealtimeSync, type SyncStatus } from '../../hooks/useRealtimeSync'
import { useLocalAnalytics } from '../../hooks/useLocalAnalytics'
import { SEO } from '../SEO'

const TITLES: Record<string, string> = {
  '/': 'Overview',
  '/habits': 'Habit Tracker',
  '/finance': 'Finance',
  '/finance/cashflow': 'Cash-flow forecast',
  '/finance/weekly-review': 'Weekly review',
  '/garage': 'Garage',
  '/tasks': 'Tasks',
  '/wealth': 'Wealth',
  '/meals': 'Meals',
  '/sleep': 'Sleep',
  '/sleep/history': 'Sleep history',
  '/career': 'Career',
  '/career/goals': 'Career Goals',
  '/diary': 'Diary',
  '/assistant': 'AI Assistant',
  '/notifications': 'Notifications',
  '/more': 'More',
  '/more/notes': 'Notes',
  '/more/offers': 'Offers',
  '/more/essentials': 'Routine essentials',
  '/more/buy-list': 'Buy list',
  '/more/grocery-list': 'Grocery list',
  '/more/people': 'People',
  '/more/medications': 'Medications',
  '/more/occipital-care': 'Occipital care',
}

const DESCRIPTIONS: Record<string, string> = {
  '/': 'Daily quote, manifestation, habits, sleep, and AI money notes — your whole life at a glance.',
  '/habits': 'Tick your daily habits, track streaks, and see the monthly overview grid.',
  '/finance': 'Net worth, budgets, transactions, cards, and spending reports.',
  '/finance/cashflow': 'Projected balance over the next 90 days from expected income and fixed bills.',
  '/finance/weekly-review': 'This week vs last week: spend, top categories, and biggest transactions.',
  '/garage': 'Fuel fills, mileage, service issues, and maintenance logs for every vehicle you own.',
  '/tasks': 'Tasks with priorities, recurrence, and reminders.',
  '/wealth': 'Investments, realized P&L, FDs, loans, and net-worth tracking with live prices.',
  '/meals': 'Meal logging with AI photo analysis, nutrition trends, and weight tracking.',
  '/sleep': 'Sleep sessions, 7-night trends, and AI insights.',
  '/career': 'Career events and milestones timeline.',
  '/career/goals': '2025–2031 roadmap: net worth, portfolio, and life missions.',
  '/diary': 'Weekly diary with prompts and reflections.',
  '/assistant': 'Say or type — add tasks, log expenses and fuel, and ask about your money.',
  '/notifications': 'Everything that needs attention today, in one inbox.',
  '/more': 'All Meridian modules in one place.',
  '/more/notes': 'Notes with folders, pins, and recently deleted — synced both ways.',
  '/more/offers': 'Discount offers and coupons with expiry reminders before they lapse.',
  '/more/essentials': 'Repeat-buy products with prices, links, and reminder dates.',
  '/more/buy-list': 'Things to buy, with prices, links, and buy-by dates.',
  '/more/grocery-list': 'Grocery run checklist with quantities and prices.',
  '/more/people': 'Keep-in-touch cadences — who is due a hello this week.',
  '/more/medications': 'Daily pill schedule — reminders fire on your phone.',
  '/more/occipital-care': 'Guided occipital-neuralgia exercises and daily care habits.',
}

export function AppShell() {
  const location = useLocation()
  const { user } = useAuth()
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting')
  useRealtimeSync(user?.id ?? '', setSyncStatus)
  useLocalAnalytics()
  const title = TITLES[location.pathname] ?? 'Meridian'
  return (
    <div className="min-h-screen bg-canvas">
      <SEO
        title={title}
        description={DESCRIPTIONS[location.pathname] ?? 'Personal life tracker — finance, habits, sleep, wealth, and more.'}
        path={location.pathname}
        noIndex
      />
      {/* Ambient OxygenOS glow field — the glass cards blur over this */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="hero-breathe absolute -top-48 left-[6%] h-[420px] w-[620px] rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(155,140,255,0.13), transparent)' }}
        />
        <div
          className="hero-breathe absolute -bottom-56 right-[2%] h-[460px] w-[640px] rounded-full"
          style={{
            background: 'radial-gradient(closest-side, rgba(62,230,176,0.07), transparent)',
            animationDelay: '-4s',
          }}
        />
        <div
          className="absolute right-[30%] top-[38%] h-[320px] w-[420px] rounded-full"
          style={{ background: 'radial-gradient(closest-side, rgba(77,163,255,0.05), transparent)' }}
        />
      </div>
      <Sidebar />
      <div className="relative z-10 pl-0 lg:pl-60">
        <Topbar title={title} syncStatus={syncStatus} />
        <FinanceQuickActions />
        <main className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BottomNav />
      {/* Floating Add-transaction — Finance screen only, viewport-fixed.
          Rendered here (outside every transformed/animated ancestor) so
          `fixed` anchors to the viewport, not a page box. */}
      {location.pathname === '/finance' && (
        <Link
          to="/finance/transactions/new"
          aria-label="Add transaction"
          className="fixed bottom-24 right-4 z-40 inline-flex h-12 items-center gap-1.5 rounded-full bg-[#3EE6B0] px-4 text-sm font-semibold text-[#0A0A0C] shadow-[0_16px_40px_rgba(62,230,176,0.35)] transition-all hover:brightness-110 active:scale-95 sm:right-6 lg:bottom-6 lg:right-10"
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} /> Add transaction
        </Link>
      )}
    </div>
  )
}
