/**
 * AppShell — Spendee-style synced-overview layout: fixed sidebar (lg),
 * sticky topbar, centered content, floating bottom nav on mobile.
 * Owns the realtime subscription and surfaces its live status in Topbar.
 */
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { BottomNav } from './BottomNav'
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
      <Sidebar />
      <div className="pl-0 lg:pl-60">
        <Topbar title={title} syncStatus={syncStatus} />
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
    </div>
  )
}
