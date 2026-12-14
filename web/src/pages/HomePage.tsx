/**
 * HomePage — fold.money-style 3-column dashboard.
 * Left: upcoming reminders · Center: balance + trend + allocation · Right: recent transactions
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Lightbulb, Sparkles } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useTransactions } from '../hooks/data/useTransactions'
import { useBankAccounts } from '../hooks/data/useBankAccounts'
import { useCreditCards } from '../hooks/data/useCreditCards'
import { useFixedExpenses } from '../hooks/data/useFixedExpenses'
import { useReceivables } from '../hooks/data/useReceivables'
import { useHoldings } from '../hooks/data/useInvestments'
import { useFuelFills } from '../hooks/data/useGarage'
import { useHabitLogs, useSettingsContent, useSleepLogs } from '../hooks/data/usePersonal'
import { useUserSettings } from '../hooks/data/useMisc'
import { Card } from '../components/ui/Card'
import { StatCard, Skeleton } from '../components/ui/Shared'
import { TrendArea, GroupedBars, Donut } from '../components/charts/Charts'
import { AnimatedNumber, AuroraBackdrop, blurItem, dropItem, staggerContainer, riseItem } from '../components/motion/shared'
import { SEO } from '../components/SEO'
import { getCategoryIcon } from '../lib/categoryMap'
import { formatDate, paiseToRupees, paiseToRupeesCompact } from '../lib/format'
import { istMonthKey, istNow } from '../lib/istDate'
import { quoteForDate, stressTechniquesForDate, PRINCIPLES, manifestationForDate, imaginationForDate } from '../lib/dailyContent'
import { getCategory } from '../lib/categoryMap'
import { todayKey, parseHabits, dayProgress, habitStreak, effectiveHabits, parseHabitDefs } from '../lib/habits'
import { supabase } from '../lib/supabase'
import type { Transaction } from '../types'

function getLast30DaysTotals(
  transactions: Transaction[] | undefined,
  fixedExpenses?: Array<{ name: string }>,
) {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  // Spend side follows the same rules as the headline/monthly spend:
  // wallet loads and other transfers never count as spending.
  const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
  const excluded = new Set([
    'rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load',
    ...(fixedExpenses ?? []).map((f) => f.name.toLowerCase()),
  ])
  let spent = 0
  let income = 0
  for (const t of transactions ?? []) {
    const d = new Date(t.date).getTime()
    if (d < cutoff) continue
    if (t.type === 'income' || t.type === 'lent') income += t.amount
    else if (spendTypes.has(t.type) && !excluded.has(t.category.toLowerCase())) spent += t.amount
  }
  return { spent, income }
}

export function HomePage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''

  const { data: txns, isLoading: txLoading } = useTransactions(userId)
  const { data: accounts, isLoading: accLoading } = useBankAccounts(userId)
  const { data: cards } = useCreditCards(userId)
  const { data: fixed } = useFixedExpenses(userId)
  const { data: receivables } = useReceivables(userId)
  const { data: holdings } = useHoldings(userId)
  const { data: fuelFills } = useFuelFills(userId)
  const { data: habitLogs } = useHabitLogs(userId)
  const { data: settings } = useSettingsContent(userId)
  const { data: userSettings } = useUserSettings(userId)
  const { data: sleepLogs } = useSleepLogs(userId)

  // Daily quote + habits (Home hero)
  const quote = quoteForDate()
  const techniques = stressTechniquesForDate()
  const today = todayKey()
  const habitByDay = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const l of habitLogs ?? []) m.set(l.log_date, parseHabits(l.habits))
    return m
  }, [habitLogs])
  const ticked = habitByDay.get(today) ?? []
  // The user's own habit set (edited/added in Habits), not the 10-item catalog:
  // a removed habit must not inflate the denominator ("8 of 10" with 8 habits).
  const habitList = useMemo(
    () => effectiveHabits(parseHabitDefs(settings?.habit_defs)),
    [settings?.habit_defs]
  )
  const habitDone = ticked.filter((k) => habitList.some((h) => h.key === k)).length
  const habitPct = Math.round(dayProgress(ticked, habitList) * 100)
  const bestStreak = habitList.reduce(
    (m, h) => Math.max(m, habitStreak(h.key, (k) => habitByDay.get(k) ?? [])),
    0
  )

  // Sleep info
  const sleepInfo = useMemo(() => {
    const sorted = [...(sleepLogs ?? [])].sort(
      (a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()
    )
    const last = sorted[0] ?? null
    const last7 = sorted.slice(0, 7)
    const avg =
      last7.length > 0
        ? last7.reduce((s, e) => s + Math.max(0, (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 3_600_000), 0) / last7.length
        : null
    return { last, avg, count: sorted.length }
  }, [sleepLogs])
  const lastNightHours = sleepInfo.last
    ? Math.max(0, (new Date(sleepInfo.last.end_time).getTime() - new Date(sleepInfo.last.start_time).getTime()) / 3_600_000)
    : null

  // AI finance commentary
  const [financeNote, setFinanceNote] = useState<string | null>(null)
  const [noteExpanded, setNoteExpanded] = useState(false)
  const [financeLoading, setFinanceLoading] = useState(false)
  const [financeFetchedAt, setFinanceFetchedAt] = useState(0)

  const fetchFinanceNote = async (force = false) => {
    if (financeLoading) return
    if (!force && financeFetchedAt && Date.now() - financeFetchedAt < 6 * 3600 * 1000) return
    setFinanceLoading(true)
    try {
      const now = new Date()
      const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      const prevKey = now.getMonth() === 0 ? `${now.getFullYear() - 1}-12` : `${now.getFullYear()}-${String(now.getMonth()).padStart(2, '0')}`
      // Wallet loads / rent / SIP are transfers, not real spends — exclude
      // them so the note talks about actual spending, not wallet top-ups.
      const excluded = new Set(['rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load'])
      const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
      const isSpend = (t: Transaction) =>
        spendTypes.has(t.type) &&
        !excluded.has(t.category.toLowerCase()) &&
        !((t.notes ?? '').toLowerCase().includes('wallet load') || (t.notes ?? '').toLowerCase().includes('payzapp'))
      const monthTxns = (txns ?? []).filter((t) => isSpend(t) && t.date.slice(0, 7) === monthKey)
      const prevTxns = (txns ?? []).filter((t) => isSpend(t) && t.date.slice(0, 7) === prevKey)
      const byCat = new Map<string, { amount: number; count: number }>()
      for (const t of monthTxns) {
        const c = byCat.get(t.category) ?? { amount: 0, count: 0 }
        c.amount += t.amount / 100
        c.count += 1
        byCat.set(t.category, c)
      }
      const categories = [...byCat.entries()]
        .map(([category, v]) => ({ category, amountRupees: Math.round(v.amount), count: v.count }))
        .sort((a, b) => b.amountRupees - a.amountRupees)
      const monthIncome = (txns ?? [])
        .filter((t) => t.type === 'income' && t.date.slice(0, 7) === monthKey)
        .reduce((s, t) => s + t.amount / 100, 0)
      const bankBalance = (accounts ?? []).reduce((s, a) => s + (a.amount ?? 0), 0) / 100
      const cardOutstanding = (cards ?? []).reduce((s, c) => s + (c.balance ?? c.current_outstanding ?? 0), 0) / 100
      // Net lent outstanding (partial payments count; advance credit nets off).
      const lentOut = (receivables ?? [])
        .filter((r) => r.type === 'lent')
        .reduce((s, r) => s + (r.amount - (r.paid_amount ?? 0)) / 100, 0)
      const { data, error } = await supabase.functions.invoke('ai-finance-comment', {
        body: {
          context: {
            monthLabel: now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
            totalSpendRupees: Math.round(monthTxns.reduce((s, t) => s + t.amount / 100, 0)),
            budgetRupees: null,
            topDay: null,
            biggestTx: null,
            lastMonthTotalRupees: prevTxns.length > 0 ? Math.round(prevTxns.reduce((s, t) => s + t.amount / 100, 0)) : null,
            categories: categories.slice(0, 8),
            monthIncomeRupees: Math.round(monthIncome),
            bankBalanceRupees: Math.round(bankBalance),
            cardOutstandingRupees: Math.round(cardOutstanding),
            lentOutRupees: Math.round(lentOut),
            borrowedRupees: null,
          },
        },
      })
      if (!error && data?.comment) {
        setFinanceNote(data.comment as string)
        setFinanceFetchedAt(Date.now())
      } else {
        // AI unreachable — still show a useful local summary, never an empty card.
        const localTotal = Math.round(monthTxns.reduce((s, t) => s + t.amount / 100, 0))
        const localPrev = Math.round(prevTxns.reduce((s, t) => s + t.amount / 100, 0))
        const top = categories[0]
        setFinanceNote((prev) =>
          prev ??
          `You spent ₹${localTotal.toLocaleString('en-IN')} this month${top ? `, mostly on ${top.category} (₹${top.amountRupees.toLocaleString('en-IN')})` : ''}${localPrev > 0 ? ` — ${localTotal <= localPrev ? 'down' : 'up'} vs ₹${localPrev.toLocaleString('en-IN')} last month` : ''}.`,
        )
      }
    } catch {
      setFinanceNote((prev) => prev ?? 'Your money note could not load right now — your stats below are up to date.')
    } finally {
      setFinanceLoading(false)
    }
  }

  useEffect(() => {
    if (txns !== undefined && txns.length >= 0) fetchFinanceNote()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txns])

  // Principles carousel (5s auto-rotate)
  const [principleIndex, setPrincipleIndex] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => {
      setPrincipleIndex((i) => (i + 1) % PRINCIPLES.length)
    }, 5000)
    return () => window.clearInterval(t)
  }, [])
  const principle = PRINCIPLES[principleIndex]

  const totalBalance = (accounts ?? []).reduce((s, a) => s + (a.amount ?? 0), 0)
  const totalCardOutstanding = (cards ?? []).reduce((s, c) => s + (c.balance ?? c.current_outstanding ?? 0), 0)
  const portfolioValue = (holdings ?? []).reduce(
    (s, h) => s + (h.current_value ?? (h.quantity * (h.current_price ?? 0))),
    0
  )
  const netWorth = totalBalance - totalCardOutstanding + portfolioValue

  const monthKey = istMonthKey()
  const monthTxns = useMemo(
    () => (txns ?? []).filter((t) => t.date.slice(0, 7) === monthKey),
    [txns, monthKey]
  )
  const monthSpend = useMemo(() => {
    // Same as mobile app's getMonthlyExpenses() — excludes fixed exp names,
    // rent/sip/wallet categories, adds garage fuel fills
    const excluded = new Set([
      'rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load',
      ...(fixed ?? []).map((f) => f.name.toLowerCase()),
    ])
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const monthTxs = (txns ?? []).filter(
      (t) =>
        t.date.slice(0, 7) === monthKey &&
        spendTypes.has(t.type) &&
        !excluded.has(t.category.toLowerCase())
    )
    let total = monthTxs.reduce((s, t) => s + t.amount, 0)
    const fuelTxAmount = monthTxs
      .filter((t) => t.type === 'fuel_purchase')
      .reduce((s, t) => s + t.amount, 0)
    const fuelFillAmount = (fuelFills ?? [])
      .filter((f) => f.date.slice(0, 7) === monthKey)
      .reduce((s, f) => s + f.amount, 0)
    if (fuelFillAmount > fuelTxAmount) {
      total += fuelFillAmount - fuelTxAmount
    }
    return total
  }, [txns, monthKey, fixed, fuelFills])
  // Budget is stored in rupees on the settings row; the spend is in paise.
  const monthlyBudget = (userSettings?.monthly_budget ?? 0) * 100
  const budgetLeft = monthlyBudget > 0 ? monthlyBudget - monthSpend : 0
  const hasMoneyChips = monthSpend > 0 || monthlyBudget > 0
  const monthIncome = monthTxns
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amount, 0)

  // 30-day trend for chart — spend only (wallet loads & other transfers
  // excluded so a top-up day doesn't spike the curve).
  const trend = useMemo(() => {
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const excluded = new Set([
      'rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load',
      ...(fixed ?? []).map((f) => f.name.toLowerCase()),
    ])
    const days: Array<{ label: string; value: number }> = []
    for (let i = 29; i >= 0; i--) {
      const d = new Date(istNow().getTime() - i * 86400000)
      const key = d.toISOString().slice(0, 10)
      const total = (txns ?? [])
        .filter(
          (t) =>
            t.date.slice(0, 10) === key &&
            spendTypes.has(t.type) &&
            !excluded.has(t.category.toLowerCase()),
        )
        .reduce((s, t) => s + t.amount, 0)
      days.push({ label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: total })
    }
    return days
  }, [txns, fixed])

  const { spent: spent30, income: income30 } = getLast30DaysTotals(txns, fixed)

  // Spendee-style cash flow: weekly inflow vs outflow buckets (last 5 weeks)
  const cashFlow = useMemo(() => {
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const buckets: Array<{ label: string; inflow: number; outflow: number }> = []
    for (let w = 4; w >= 0; w--) {
      const end = new Date(istNow().getTime() - w * 7 * 86400000)
      const start = new Date(end.getTime() - 6 * 86400000)
      const inBucket = (t: Transaction) => {
        const ts = new Date(t.date).getTime()
        return ts >= start.getTime() && ts <= end.getTime() + 86399999
      }
      let inflow = 0
      let outflow = 0
      for (const t of txns ?? []) {
        if (!inBucket(t)) continue
        if (t.type === 'income') inflow += t.amount
        else if (spendTypes.has(t.type)) outflow += t.amount
      }
      const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
      buckets.push({ label: `${fmt(start)} – ${fmt(end)}`, inflow, outflow })
    }
    return buckets
  }, [txns])

  // This month's expense donut (Spendee "Expenses" card).
  // Wallet loads / rent / SIP / investments / housing and fixed-expense
  // names are transfers, not spending — same exclusions as monthSpend
  // above (and the mobile Monthly Spend screen), so the donut always
  // agrees with the headline figure.
  const monthDonut = useMemo(() => {
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const excluded = new Set([
      'rent', 'sip', 'investments', 'housing', 'wallet loads', 'wallet load',
      ...(fixed ?? []).map((f) => f.name.toLowerCase()),
    ])
    const map = new Map<string, number>()
    for (const t of monthTxns) {
      if (!spendTypes.has(t.type)) continue
      if (excluded.has(t.category.toLowerCase())) continue
      map.set(t.category, (map.get(t.category) ?? 0) + t.amount)
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value, color: getCategory(name).color }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6)
  }, [monthTxns, fixed])

  const manifestation = manifestationForDate()
  const imagination = imaginationForDate()

  // Upcoming reminders: fixed expenses by billing day this month + due receivables
  const upcomingFixed = useMemo(() => {
    const now = istNow()
    const today = now.getDate()
    return (fixed ?? [])
      .filter((f) => f.billing_day >= today - 1 && f.billing_day <= today + 14)
      .slice(0, 5)
  }, [fixed])

  const dueReceivables = useMemo(
    () =>
      (receivables ?? [])
        .filter((r) => r.status !== 'paid' && new Date(r.due_date).getTime() >= Date.now() - 86400000)
        .slice(0, 4),
    [receivables]
  )

  const recentTxns = (txns ?? []).filter((t) => t.type !== 'credit_card_bill').slice(0, 5)

  if (txLoading || accLoading) return <Skeleton className="h-[480px] w-full" />

  return (
    <motion.div
      className="relative space-y-6"
      initial="hidden"
      animate="show"
      variants={staggerContainer(0.07)}
    >
      <AuroraBackdrop />
      <SEO
        title="Meridian — Personal Life Tracker"
        description="Your whole life, one dark dashboard: daily quotes, habits, sleep, AI money notes, finance, wealth, and more."
        path="/"
      />
      {/* Daily quote + habit progress + sleep hero */}
      <motion.div variants={riseItem} className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-2">
          <div className="space-y-2.5 px-5 pt-5 pb-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet">
              ☀️ Today's quote
            </p>
            <motion.p
              variants={blurItem}
              className="text-lg font-semibold leading-relaxed text-white"
            >
              "{quote.text}"
            </motion.p>
            <p className="text-right text-xs text-white/40">— {quote.source}</p>
          </div>
        </Card>

        <Card>
          <Link to="/habits" className="block">
            <div className="space-y-3 px-5 py-5 transition-colors hover:bg-white/2">
              <div className="flex items-baseline justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">
                  Habits today
                </p>
                <span className="text-[10px] text-white/30">View all →</span>
              </div>
              <p className="text-3xl font-extrabold tracking-tight text-white tnum">{habitPct}%</p>
              <div className="h-2 overflow-hidden rounded-full bg-white/8">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet to-sky"
                  style={{ width: `${Math.max(habitPct, 3)}%` }}
                />
              </div>
              <p className="text-xs text-white/40">
                {habitDone} of {habitList.length} done
                {bestStreak > 0 ? ` · best streak ${bestStreak}d 🔥` : ''}
              </p>
            </div>
          </Link>
        </Card>

        <Card>
          <Link to="/sleep" className="block">
            <div className="space-y-3 px-5 py-5 transition-colors hover:bg-white/2">
              <div className="flex items-baseline justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">
                  Sleep
                </p>
                <span className="text-[10px] text-white/30">→</span>
              </div>
              {lastNightHours !== null ? (
                <>
                  <p className="text-3xl font-extrabold tracking-tight text-white tnum">
                    {Math.floor(lastNightHours)}h {Math.round((lastNightHours % 1) * 60)}m
                  </p>
                  <p className="text-xs text-white/40">
                    last night · {sleepInfo.count} nights
                    {sleepInfo.avg ? ` · 7-night avg ${sleepInfo.avg.toFixed(1)}h` : ''}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-2xl font-extrabold tracking-tight text-white/70">🌙</p>
                  <p className="text-xs text-white/40">No nights logged yet</p>
                </>
              )}
            </div>
          </Link>
        </Card>
      </motion.div>

      {/* Daily Manifestation + Imagination (phone parity — rotates daily, no reminders) */}
      <motion.div variants={riseItem} className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="border-violet/25 bg-gradient-to-br from-violet/10 to-transparent">
          <div className="space-y-2.5 px-5 py-5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-violet/15 text-violet">
              <Sparkles className="h-4 w-4" />
            </span>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-violet">
              Manifestation
            </p>
            <p className="text-[15px] font-medium leading-relaxed text-white">“{manifestation}”</p>
          </div>
        </Card>
        <Card className="border-amber/25 bg-gradient-to-br from-amber/10 to-transparent">
          <div className="space-y-2.5 px-5 py-5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber/15 text-amber">
              <Lightbulb className="h-4 w-4" />
            </span>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber">
              Imagination
            </p>
            <p className="text-[15px] font-medium leading-relaxed text-white">“{imagination}”</p>
          </div>
        </Card>
      </motion.div>

      {/* AI finance note + stress + principles carousel */}
      <motion.div variants={riseItem} className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:auto-rows-fr">
        <Card className="lg:col-span-1 border-mint/25 bg-gradient-to-br from-mint/8 to-transparent">
          <div
            className="flex h-full cursor-pointer flex-col justify-between gap-4 px-5 py-5"
            role="button"
            tabIndex={0}
            aria-expanded={noteExpanded}
            aria-label={noteExpanded ? 'Money note expanded — tap to show less' : 'Money note — tap card to read more'}
            onClick={() => setNoteExpanded((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setNoteExpanded((v) => !v)
              }
            }}
          >
            <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-mint">
                Money note · AI
              </p>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  fetchFinanceNote(true)
                }}
                className="text-mint/60 hover:text-mint"
                aria-label="Refresh finance note"
              >
                <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            {/* Collapsed: clamped to the height of the Stress card beside it
                (header + two techniques ≈ 5 relaxed lines). No `block` class
                here — Tailwind emits `.block` after `.line-clamp-*`, and its
                display:block overrides the clamp's display:-webkit-box,
                silently disabling the clamp (the old always-expanded bug).
                Tapping anywhere on the card toggles the full text. */}
            <p className={`text-sm leading-relaxed text-white/75 ${noteExpanded ? '' : 'line-clamp-5'}`}>
              {financeLoading && !financeNote
                ? 'Reading your spends…'
                : financeNote ?? 'Log a few transactions and AI will comment on your spending.'}
            </p>
            {hasMoneyChips && (
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full border border-mint/30 px-2.5 py-1 text-[10.5px] font-semibold text-mint">
                  {paiseToRupees(monthSpend)} spent
                </span>
                {monthlyBudget > 0 && (
                  <>
                    <span className="rounded-full border border-mint/30 px-2.5 py-1 text-[10.5px] font-semibold text-mint">
                      {paiseToRupees(monthlyBudget)} budget
                    </span>
                    <span className="rounded-full border border-mint/30 px-2.5 py-1 text-[10.5px] font-semibold text-mint">
                      {budgetLeft < 0 ? '−' : ''}{paiseToRupees(Math.abs(budgetLeft))} left
                    </span>
                  </>
                )}
              </div>
            )}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-1">
          <div className="flex h-full flex-col gap-3 px-5 py-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/40">
              Stress release · 2 easy techniques
            </p>
            {techniques.map((t) => (
              <div key={t.name} className="flex gap-3">
                <span className="text-xl">{t.emoji}</span>
                <div>
                  <p className="text-sm font-semibold text-white">{t.name}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/45">{t.steps}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-1 border-mint/20 bg-gradient-to-br from-mint/6 to-transparent">
          <div className="flex h-full flex-col justify-between gap-4 px-5 py-5">
            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-mint">
                Growth principles
              </p>
              <div key={principleIndex} className="animate-[fadeIn_0.4s_ease]">
                <p className="text-sm font-bold text-white">{principle.title}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-white/55">{principle.body}</p>
              </div>
            </div>
            <div className="flex justify-center gap-1.5">
              {PRINCIPLES.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === principleIndex ? 'w-5 bg-mint' : 'w-1.5 bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>
        </Card>
      </motion.div>

      {/* Row of stat cards — physics drop-in settle */}
      <motion.div variants={dropItem} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Balance" value={totalBalance} format={paiseToRupeesCompact} />
        <StatCard
          label="Card Outstanding"
          value={totalCardOutstanding}
          format={paiseToRupeesCompact}
          change={totalCardOutstanding > 0 ? undefined : 'clear'}
        />
        <StatCard
          label="Portfolio"
          value={portfolioValue}
          format={paiseToRupeesCompact}
          color="#9B8CFF"
        />
        <StatCard
          label="Net Worth"
          value={netWorth}
          format={paiseToRupeesCompact}
          color={netWorth >= 0 ? '#3EE6B0' : '#FF4D66'}
        />
      </motion.div>

      {/* 3-column main grid — items-start so the Recent transactions card
          sizes to its list instead of stretching to the tallest column */}
      <motion.div variants={riseItem} className="columns-1 gap-4 md:columns-2 xl:columns-3">
        <div className="mb-4 break-inside-avoid">
          <Card>
            <div className="flex items-center justify-between px-5 pt-5">
              <h3 className="text-sm font-semibold text-white">Upcoming bills</h3>
              <Link to="/finance/fixed" className="text-xs text-white/40 hover:text-white">
                View all
              </Link>
            </div>
            <div className="px-5 py-3">
              {upcomingFixed.length === 0 && (
                <p className="py-6 text-center text-sm text-white/30">No upcoming bills</p>
              )}
              {upcomingFixed.map((f) => {
                const CatIcon = getCategoryIcon(f.category)
                return (
                  <div
                    key={f.id}
                    className="flex items-center gap-3 border-b border-white/5 py-2.5 last:border-0"
                  >
                    <CatIcon className="h-4 w-4 text-white/30" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-white/80">{f.name}</p>
                      <p className="text-xs text-white/35">Due day {f.billing_day}</p>
                    </div>
                    <span className="text-sm font-medium text-white">{paiseToRupees(f.amount)}</span>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
          <Card>
            <div className="flex items-center justify-between px-5 pt-5">
              <h3 className="text-sm font-semibold text-white">Lent / borrowed</h3>
              <Link to="/finance/lent" className="text-xs text-white/40 hover:text-white">
                View all
              </Link>
            </div>
            <div className="px-5 py-3">
              {dueReceivables.length === 0 && (
                <p className="py-6 text-center text-sm text-white/30">Nothing outstanding</p>
              )}
              {dueReceivables.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center gap-3 border-b border-white/5 py-2.5 last:border-0"
                >
                  {r.type === 'lent' ? (
                    <ArrowUpRight className="h-4 w-4 text-mint" />
                  ) : (
                    <ArrowDownLeft className="h-4 w-4 text-red-soft" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-white/80">{r.person_name}</p>
                    <p className="text-xs text-white/35">{formatDate(r.due_date)}</p>
                  </div>
                  <span className="text-sm font-medium text-white">{paiseToRupees(r.amount)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
          {/* Spendee-style expenses donut for the month */}
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-white/50">Expenses</p>
                <AnimatedNumber
                  value={monthSpend}
                  format={paiseToRupeesCompact}
                  className="mt-1 text-xl font-semibold tracking-tight text-white tnum"
                />
              </div>
              <Link to="/finance/monthly" className="flex items-center gap-1 text-xs text-white/40 hover:text-white">
                More <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-2">
              <Donut data={monthDonut} height={170} formatter={paiseToRupeesCompact} centerLabel="This month" />
            </div>
            <div className="mt-2 space-y-1.5">
              {monthDonut.slice(0, 4).map((c) => (
                <div key={c.name} className="flex items-center gap-2 text-xs">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="flex-1 truncate text-white/60">{c.name}</span>
                  <span className="font-medium text-white tnum">{paiseToRupeesCompact(c.value)}</span>
                </div>
              ))}
              {monthDonut.length === 0 && (
                <p className="py-2 text-center text-xs text-white/30">No spending logged this month</p>
              )}
            </div>
          </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
          <Card>
            <div className="px-5 pt-5">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-xs font-medium text-white/50">This month</p>
                  <AnimatedNumber
                    value={monthSpend}
                    format={paiseToRupees}
                    className="mt-1 text-3xl font-bold tracking-tight text-white tnum"
                  />
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-white/50">Income</p>
                  <AnimatedNumber
                    value={monthIncome}
                    format={paiseToRupeesCompact}
                    className="mt-1 text-lg font-semibold text-mint tnum"
                  />
                </div>
              </div>
              <div className="mt-4">
                <TrendArea data={trend} height={110} color="#9B8CFF" formatter={paiseToRupeesCompact} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-px border-t border-white/10">
              <div className="px-5 py-3">
                <p className="text-[11px] uppercase tracking-wide text-white/40">Spent · 30d</p>
                <AnimatedNumber
                  value={spent30}
                  format={paiseToRupeesCompact}
                  className="text-sm font-semibold text-white tnum"
                />
              </div>
              <div className="border-l border-white/10 px-5 py-3">
                <p className="text-[11px] uppercase tracking-wide text-white/40">Inflow · 30d</p>
                <AnimatedNumber
                  value={income30}
                  format={paiseToRupeesCompact}
                  className="text-sm font-semibold text-mint tnum"
                />
              </div>
            </div>
          </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
          {/* Spendee-style cash flow: weekly inflow vs outflow */}
          <Card className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-white/50">Cash flow</p>
                <p className="mt-1 text-lg font-semibold tracking-tight text-white tnum">
                  {paiseToRupeesCompact(income30 - spent30)}
                  <span className="ml-2 text-xs font-normal text-white/40">net · 30d</span>
                </p>
              </div>
              <Link to="/finance/cashflow" className="flex items-center gap-1 text-xs text-white/40 hover:text-white">
                Forecast <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-3">
              <GroupedBars data={cashFlow} height={150} formatter={paiseToRupeesCompact} />
            </div>
          </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
        <Card>
          <div className="flex items-center justify-between px-5 pt-5">
            <h3 className="text-sm font-semibold text-white">Recent transactions</h3>
            <Link to="/finance/transactions" className="text-xs text-white/40 hover:text-white">
              View all
            </Link>
          </div>
          <div className="px-5 py-3">
            {recentTxns.length === 0 && (
              <p className="py-6 text-center text-sm text-white/30">No transactions yet</p>
            )}
            {recentTxns.map((t) => {
              const CatIcon = getCategoryIcon(t.category)
              const isOut = t.type !== 'income'
              return (
                <div
                  key={t.id}
                  className="flex items-center gap-3 border-b border-white/5 py-2.5 last:border-0"
                >
                  <CatIcon className="h-4 w-4 text-white/30" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-white/80">{t.category}</p>
                    <p className="text-xs text-white/35">{formatDate(t.date)}</p>
                  </div>
                  <span className={`text-sm font-medium tnum ${isOut ? 'text-white' : 'text-mint'}`}>
                    {isOut ? '−' : '+'}
                    {paiseToRupees(t.amount)}
                  </span>
                </div>
              )
            })}
          </div>
        </Card>
        </div>
      </motion.div>
    </motion.div>
  )
}