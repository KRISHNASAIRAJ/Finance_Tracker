import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { History, Lock, Plus, RefreshCw, Sparkles, Target, Wallet, ChevronRight, TrendingUp, Check } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useFDs,
  useHoldings,
  useInvestmentGoals,
  useLoans,
  usePortfolioSnapshots,
  useRefreshPrices,
  investKeys,
} from '../../hooks/data/useInvestments'
import {
  usePortfolioActionPlan,
  useSavePortfolioActionPlan,
} from '../../hooks/data/useMisc'
import { useQueryClient } from '@tanstack/react-query'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { Donut, TrendArea, TrendLine } from '../../components/charts/Charts'
import { useRealizedTrades } from '../../hooks/data/useRealized'
import { useIpoFeed } from '../../hooks/data/useIpos'
import { ipoStatusOf, todayIst } from '../../lib/ipoFeed'
import { equityHoldingTrend } from '../../lib/holdingTrend'
import { BACKFILL_DAILY } from '../../data/portfolioHistoryBackfill'
import { Button } from '../../components/ui/Button'
import { PageHeader, Skeleton, StatCard } from '../../components/ui/Shared'
import { Field } from '../../components/ui/Field'
import { formatDate, paiseToRupees, paiseToRupeesCompact } from '../../lib/format'
import { toast } from '../../components/ui/Toast'
import type { Holding } from '../../types'

const ALLOC_COLORS = ['#9B8CFF', '#3EE6B0', '#4DA3FF', '#FFB547', '#FF4D66', '#9B8CFF']

/** Known allocation categories — mirrors mobile/src/modules/equity/store.ts. */
const ALLOC_CATEGORIES = ['Equity', 'Mutual Funds', 'ETF', 'Gold', 'Realty', 'Other']

/**
 * Effective allocation category for a holding. An explicit category wins
 * (trimmed + validated against the known list); otherwise it falls back to
 * the holding type. Mirrors the mobile helper so both apps agree.
 */
export function allocCategoryOf(h: Holding): string {
  const raw = (h.allocation_category ?? '').trim()
  if (raw) {
    const match = ALLOC_CATEGORIES.find((c) => c.toLowerCase() === raw.toLowerCase())
    if (match) return match
  }
  if (h.type === 'mf') return 'Mutual Funds'
  if (h.type === 'etf') return 'ETF'
  if (h.type === 'equity') return 'Equity'
  return 'Other'
}

export function WealthDashboardPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const qc = useQueryClient()
  const { data: holdings, isLoading } = useHoldings(userId)
  const { data: goals } = useInvestmentGoals(userId)
  const { data: loans } = useLoans(userId)
  const { data: fds } = useFDs(userId)
  const { data: plan } = usePortfolioActionPlan(userId)
  const savePlan = useSavePortfolioActionPlan(userId)
  const refreshPrices = useRefreshPrices()

  const [draft, setDraft] = useState('')
  const [savingPlan, setSavingPlan] = useState(false)
  const { data: realizedTrades } = useRealizedTrades(userId)
  const { data: snapshots } = usePortfolioSnapshots(userId)
  const [portfolioRange, setPortfolioRange] = useState<'1W' | '1M' | '6M' | '1Y' | 'ALL'>('1M')
  const { data: ipoFeed } = useIpoFeed()
  const ipoToday = todayIst()
  const openIpos = (ipoFeed ?? []).filter((ipo) => ipoStatusOf(ipo, ipoToday) === 'open')
  const upcomingIpos = (ipoFeed ?? []).filter((ipo) => ipoStatusOf(ipo, ipoToday) === 'upcoming')
  const ipoSpotlight = openIpos.length > 0 ? openIpos : upcomingIpos
  const ipoLabel = openIpos.length > 0 ? 'OPEN' : 'UPCOMING'

  useEffect(() => {
    setDraft(plan ?? '')
  }, [plan])

  const portfolioValue = useMemo(
    () =>
      (holdings ?? []).reduce(
        (s, h) => s + (h.current_value ?? h.quantity * (h.current_price ?? 0)),
        0
      ),
    [holdings]
  )

  const todayPnL = useMemo(
    () =>
      (holdings ?? []).reduce(
        (s, h) =>
          s + (h.prev_close != null ? h.quantity * ((h.current_price ?? 0) - h.prev_close) : 0),
        0
      ),
    [holdings]
  )

  // Split the day's move: stocks/ETFs and mutual funds price on different
  // clocks, so both parts are shown.
  const pnlSplit = useMemo(() => {
    let equity = 0
    let mf = 0
    for (const h of holdings ?? []) {
      if (h.prev_close == null) continue
      const change = h.quantity * ((h.current_price ?? 0) - h.prev_close)
      if (h.type === 'mf') mf += change
      else if (h.type === 'equity' || h.type === 'etf') equity += change
    }
    return { equity, mf }
  }, [holdings])

  const totalCost = useMemo(
    () => (holdings ?? []).reduce((s, h) => s + h.quantity * h.avg_buy_price, 0),
    [holdings]
  )

  const totalLoans = useMemo(() => (loans ?? []).reduce((s, l) => s + (l.amount || 0), 0), [loans])
  const totalFDs = useMemo(() => (fds ?? []).reduce((s, f) => s + (f.amount || 0), 0), [fds])
  const netWealth = portfolioValue + totalFDs - totalLoans

  const totalReturn = portfolioValue - totalCost
  const returnPct = totalCost > 0 ? (totalReturn / totalCost) * 100 : 0

  const allocationData = useMemo(() => {
    const map = new Map<string, number>()
    for (const h of holdings ?? []) {
      const cat = allocCategoryOf(h)
      const value = h.current_value ?? h.quantity * (h.current_price ?? 0)
      map.set(cat, (map.get(cat) ?? 0) + value)
    }
    let idx = 0
    return Array.from(map.entries())
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name, value, color: ALLOC_COLORS[idx++ % ALLOC_COLORS.length] }))
  }, [holdings])

  // Overall portfolio VALUE series (paise): live daily snapshots merged with
  // the bundled backfill rebuilt from real purchase lots (2023 →), a live
  // snapshot always winning on the same date.
  const mergedHistory = useMemo(() => {
    const live = (snapshots ?? []).map((s) => ({ date: String(s.date).slice(0, 10), value: s.total_value }))
    const firstLive = live.reduce((min, s) => (s.date < min ? s.date : min), '9999-12-31')
    const backfill = BACKFILL_DAILY.filter(([d]) => d < firstLive).map(([d, v]) => ({ date: d, value: v }))
    return [...backfill, ...live].sort((a, b) => a.date.localeCompare(b.date))
  }, [snapshots])

  const portfolioSeries = useMemo(() => {
    const sorted = mergedHistory
    const days =
      portfolioRange === '1W' ? 7 : portfolioRange === '1M' ? 30 : portfolioRange === '6M' ? 182
        : portfolioRange === 'ALL' ? Number.POSITIVE_INFINITY : 365
    const cutoff =
      days === Number.POSITIVE_INFINITY
        ? '0000-00-00'
        : new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
    // A range with fewer than 2 points still shows the full history so the
    // chart is never blank; the range buttons stay visible to switch back.
    const inRange = sorted.filter((s) => s.date >= cutoff)
    const picked = inRange.length > 1 ? inRange : sorted
    return picked.map((s) => ({ label: formatDate(s.date), value: s.value }))
  }, [mergedHistory, portfolioRange])
  const portfolioUp =
    portfolioSeries.length > 1 &&
    portfolioSeries[portfolioSeries.length - 1].value >= portfolioSeries[0].value

  // Stock holding value from the Equity bucket of the daily snapshots;
  // today's live holdings value closes the series at "now".
  const holdingSeries = useMemo(() => {
    const live = (holdings ?? [])
      .filter((h) => allocCategoryOf(h) === 'Equity')
      .reduce((s, h) => s + (h.current_value ?? h.quantity * (h.current_price ?? 0)), 0)
    return equityHoldingTrend(snapshots ?? [], live, todayIst()).map((p) => ({
      label: formatDate(p.date),
      value: p.value,
    }))
  }, [holdings, snapshots])

  // Realized (closed-trade) P&L — a NUMBER only, never a chart line.
  const realized = useMemo(() => {
    const trades = realizedTrades ?? []
    const total = trades.reduce((s, t) => s + t.profit_paise, 0)
    const wins = trades.filter((t) => t.profit_paise > 0).length
    const best = trades.reduce((m, t) => (t.profit_paise > (m?.profit_paise ?? -Infinity) ? t : m), trades[0])
    const worst = trades.reduce((m, t) => (t.profit_paise < (m?.profit_paise ?? Infinity) ? t : m), trades[0])
    return { total, wins, count: trades.length, best, worst }
  }, [realizedTrades])

  // Mutual funds are not part of the closed-trade import, so their live
  // unrealized P&L is shown next to the realized number instead.
  const mfSummary = useMemo(() => {
    const list = (holdings ?? []).filter((h) => allocCategoryOf(h) === 'Mutual Funds')
    const value = list.reduce((s, h) => s + (h.current_value ?? h.quantity * (h.current_price ?? 0)), 0)
    const cost = list.reduce((s, h) => s + h.quantity * h.avg_buy_price, 0)
    return { count: list.length, value, cost, pnl: value - cost }
  }, [holdings])

  const handleRefresh = async () => {
    try {
      await refreshPrices.mutateAsync()
      await qc.invalidateQueries({ queryKey: investKeys.holdings(userId) })
      toast.success('Prices refreshed')
    } catch {
      toast.error('Failed to refresh prices')
    }
  }

  const handleSavePlan = async () => {
    setSavingPlan(true)
    try {
      await savePlan.mutateAsync(draft)
      toast.success('Action plan saved')
    } catch {
      toast.error('Failed to save action plan')
    } finally {
      setSavingPlan(false)
    }
  }

  // Same step model as mobile: every non-empty line is a step, `[x]` is done.
  const planSteps = useMemo(() => {
    if (!draft) return [] as Array<{ raw: string; text: string; done: boolean }>
    return draft
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((raw) => ({
        raw,
        done: /\[x\]/i.test(raw),
        text: raw.replace(/^[-•]\s*/, '').replace(/^\[[ x]\]\s*/i, '').trim(),
      }))
  }, [draft])
  const planDone = planSteps.filter((s) => s.done).length

  const togglePlanStep = (raw: string, done: boolean) => {
    setDraft(
      draft
        .split('\n')
        .map((line) => {
          if (line.trim() !== raw) return line
          if (done) return line.replace(/\[x\]/i, '[ ]')
          if (/\[ \]/.test(line)) return line.replace(/\[ \]/, '[x]')
          return `- [x] ${line.replace(/^[-•]\s*/, '')}`
        })
        .join('\n')
    )
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        title="Wealth"
        subtitle={`${holdings?.length ?? 0} holdings · ${goals?.length ?? 0} goals`}
        action={
          <Link to="/wealth/holdings/new">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" /> Add holding
            </Button>
          </Link>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={handleRefresh} loading={refreshPrices.isPending}>
          <RefreshCw className="h-4 w-4" /> Refresh prices
        </Button>
        <Link to="/wealth/history">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <History className="h-4 w-4" /> View history
          </Button>
        </Link>
        <Link to="/wealth/loans">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <Wallet className="h-4 w-4" /> Loans & FDs
            {(loans ?? []).length + (fds ?? []).length > 0 && (
              <span className="rounded-full bg-red-soft/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-soft">
                {(loans ?? []).length + (fds ?? []).length}
              </span>
            )}
          </Button>
        </Link>
        <Link to="/wealth/ai">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <Sparkles className="h-4 w-4" /> AI recommendations
          </Button>
        </Link>
        <Link to="/wealth/goals">
          <Button size="sm" variant="secondary" className="gap-1.5">
            <Target className="h-4 w-4" /> Goals
          </Button>
        </Link>
      </div>

      <Link to="/wealth/ipos" className="block">
        <Card className="p-4 transition-colors hover:border-red/40">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red/15">
              <TrendingUp className="h-4 w-4 text-red" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold text-white tnum">{ipoSpotlight.length}</span>
                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/40">
                  {ipoLabel} IPO{ipoSpotlight.length === 1 ? '' : 'S'}
                </span>
              </div>
              <p className="truncate text-xs text-white/35">
                {ipoSpotlight.length === 0
                  ? 'No mainboard IPOs in the window'
                  : ipoSpotlight
                      .slice(0, 2)
                      .map((ipo) => ipo.name.replace(/ Limited$/, ''))
                      .join(' · ') + (ipoSpotlight.length > 2 ? ` +${ipoSpotlight.length - 2}` : '')}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-white/25" />
          </div>
        </Card>
      </Link>

      {isLoading ? (
        <Skeleton className="h-36 w-full" />
      ) : (
        <Card className="relative overflow-hidden border-white/15 bg-card-alt p-6">
          <div
            className="pointer-events-none absolute -top-24 -left-16 h-64 w-[420px] rounded-full opacity-70"
            style={{
              background:
                'radial-gradient(closest-side, rgba(62,230,176,0.15), rgba(155,140,255,0.09), transparent)',
            }}
          />
          <div className="relative flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold tracking-[0.15em] text-white/60">NET WEALTH</p>
              <p className="mt-2 text-4xl font-extrabold tracking-tight text-white tnum">
                {paiseToRupees(netWealth)}
              </p>
              <p className="mt-1 text-xs text-white/40">Investments + FDs − Loans</p>
            </div>
          </div>
          <div className="relative mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] font-bold tracking-[0.15em] text-white/60">
                OVERALL PORTFOLIO VALUE
              </p>
              <div className="flex gap-1 rounded-full bg-raised p-1">
                {(['1W', '1M', '6M', '1Y', 'ALL'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setPortfolioRange(r)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      portfolioRange === r ? 'bg-text text-[#0A0A0C]' : 'text-text-dim hover:text-text'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            {portfolioSeries.length > 1 ? (
              <TrendArea
                data={portfolioSeries}
                height={180}
                color={portfolioUp ? '#3EE6B0' : '#FF4D66'}
                formatter={paiseToRupeesCompact}
              />
            ) : (
              <p className="py-4 text-xs text-white/35">
                {(snapshots ?? []).length === 0
                  ? 'Portfolio value history builds up from daily snapshots'
                  : 'No portfolio snapshots in this range yet — pick a wider range'}
              </p>
            )}
          </div>
          <div className="relative mt-5 flex flex-wrap items-center gap-6 border-t border-white/10 pt-5">
            <div className="flex items-center gap-2">
              <span className="text-mint">▲</span>
              <p className="text-sm font-semibold text-mint tnum">+{paiseToRupees(portfolioValue)}</p>
              <p className="text-[11px] text-white/40">Investments</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-violet">▲</span>
              <p className="text-sm font-semibold text-violet tnum">+{paiseToRupees(totalFDs)}</p>
              <p className="text-[11px] text-white/40">
                {(fds ?? []).length > 0
                  ? `${fds?.length} FD${(fds ?? []).length > 1 ? 's' : ''}`
                  : 'No FDs'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-red-soft">▼</span>
              <p className="text-sm font-semibold text-red-soft tnum">
                {totalLoans > 0 ? `−${paiseToRupees(totalLoans)}` : '₹0.00'}
              </p>
              <p className="text-[11px] text-white/40">
                {(loans ?? []).length > 0
                  ? `${loans?.length} loan${(loans ?? []).length > 1 ? 's' : ''}`
                  : 'No loans'}
              </p>
            </div>
          </div>
        </Card>
      )}

      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="Portfolio value" value={paiseToRupees(portfolioValue)} />
          <StatCard
            label="Today's P&L"
            value={`${todayPnL >= 0 ? '+' : '−'}${paiseToRupees(Math.abs(todayPnL))}`}
            change={
              pnlSplit.equity !== 0 || pnlSplit.mf !== 0
                ? `Equity ${pnlSplit.equity >= 0 ? '+' : '−'}${paiseToRupees(Math.abs(pnlSplit.equity))} · MF ${pnlSplit.mf >= 0 ? '+' : '−'}${paiseToRupees(Math.abs(pnlSplit.mf))}`
                : undefined
            }
            color={todayPnL >= 0 ? '#3EE6B0' : '#FF4D66'}
          />
          <StatCard label="Total cost" value={paiseToRupees(totalCost)} />
          <StatCard
            label="Total return"
            value={`${totalReturn >= 0 ? '+' : '−'}${paiseToRupees(Math.abs(totalReturn))}`}
            change={`${returnPct >= 0 ? '+' : ''}${returnPct.toFixed(1)}%`}
            color={totalReturn >= 0 ? '#3EE6B0' : '#FF4D66'}
          />
        </div>
      )}

      <div className="columns-1 gap-4 md:columns-2">
        <div className="mb-4 break-inside-avoid">
        <Card>
          <CardHeader title="Asset allocation" subtitle="By allocation category" />
          <CardBody>
            <Donut data={allocationData} height={190} formatter={paiseToRupeesCompact} />
            <div className="mt-3 space-y-1.5">
              {allocationData.length === 0 && (
                <p className="py-2 text-center text-sm text-white/30">No holdings yet</p>
              )}
              {allocationData.map((c) => (
                <Link
                  key={c.name}
                  to={`/wealth/allocation/${encodeURIComponent(c.name)}`}
                  className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-xs transition-colors hover:bg-white/5"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                  <span className="flex-1 truncate text-white/60">{c.name}</span>
                  <span className="font-medium text-white/80">{paiseToRupeesCompact(c.value)}</span>
                </Link>
              ))}
            </div>
          </CardBody>
        </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
        <Card>
          <CardHeader
            title="Goals"
            subtitle="Investment goal progress"
            action={
              <Link to="/wealth/goals/new" className="text-xs text-white/40 transition-colors hover:text-white">
                + Add goal
              </Link>
            }
          />
          <CardBody>
            {(goals ?? []).length === 0 ? (
              <p className="py-2 text-center text-sm text-white/30">No investment goals</p>
            ) : (
              <div className="space-y-4">
                {(goals ?? []).map((g) => {
                  const pct =
                    g.target_amount > 0
                      ? Math.min(100, (g.current_progress / g.target_amount) * 100)
                      : 0
                  return (
                    <div key={g.id}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm text-white/75">{g.goal_name}</p>
                        <p className="text-xs text-white/40">{pct.toFixed(0)}%</p>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-violet transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-white/35">
                        {paiseToRupeesCompact(g.current_progress)} of {paiseToRupeesCompact(g.target_amount)}
                        {g.target_date && ` · ${formatDate(g.target_date)}`}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </CardBody>
        </Card>
        </div>
        <div className="mb-4 break-inside-avoid">
      {/* Realized P&L — closed trades only; holdings above stay Kite-live. Number only. */}
      <Card>
        <CardHeader title="Realized P&L" />
        <CardBody>
          {(realizedTrades ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-white/30">
              No closed trades yet — realized P&L appears here after a closed-trades import on the phone.
            </p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-baseline gap-x-6 gap-y-2">
                <p className={`text-2xl font-medium tracking-tight tnum ${realized.total >= 0 ? 'text-mint' : 'text-red-soft'}`}>
                  {realized.total >= 0 ? '+' : '−'}
                  {paiseToRupees(Math.abs(realized.total))}
                </p>
                <span className="text-xs text-white/45 tnum">
                  {realized.count > 0 ? `${Math.round((realized.wins / realized.count) * 100)}% win rate` : '—'}
                </span>
                {realized.best && (
                  <span className="text-xs text-white/45">
                    Best <span className="font-semibold text-mint tnum">+{paiseToRupees(realized.best.profit_paise)}</span> · {realized.best.stock}
                  </span>
                )}
                {realized.worst && (
                  <span className="text-xs text-white/45">
                    Worst <span className="font-semibold text-red-soft tnum">−{paiseToRupees(Math.abs(realized.worst.profit_paise))}</span> · {realized.worst.stock}
                  </span>
                )}
              </div>
              {holdingSeries.length > 1 ? (
                <div className="border-t border-white/5 pt-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-white/35">
                    Stock holdings value
                  </p>
                  <TrendLine
                    data={holdingSeries}
                    color={
                      holdingSeries[holdingSeries.length - 1].value >= holdingSeries[0].value
                        ? '#3EE6B0'
                        : '#FF4D66'
                    }
                    height={160}
                    formatter={paiseToRupees}
                  />
                </div>
              ) : (
                <p className="text-xs text-white/30">
                  Stock value history builds up from daily snapshots.
                </p>
              )}
            </>
          )}
          {mfSummary.count > 0 && (
            <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-white/35">
                  Mutual funds · {paiseToRupees(mfSummary.value)}
                </p>
                <p className="text-[10px] text-white/25">invested {paiseToRupees(mfSummary.cost)}</p>
              </div>
              <p className={`text-sm font-semibold tnum ${mfSummary.pnl >= 0 ? 'text-mint' : 'text-red-soft'}`}>
                {mfSummary.pnl >= 0 ? '+' : '−'}
                {paiseToRupees(Math.abs(mfSummary.pnl))}
              </p>
            </div>
          )}
        </CardBody>
      </Card>
        </div>
        {(loans ?? []).length > 0 && (
          <div className="mb-4 break-inside-avoid">
          <Card>
            <CardHeader
              title="Loans"
              subtitle={`${loans?.length} loan${(loans ?? []).length > 1 ? 's' : ''} · ${paiseToRupees(totalLoans)} outstanding`}
              action={
                <Link to="/wealth/loans" className="text-xs text-white/40 transition-colors hover:text-white">
                  + Manage
                </Link>
              }
            />
            <CardBody>
              <div className="space-y-2">
                {(loans ?? []).map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-soft" />
                      <span className="truncate text-white/70">{l.name}</span>
                    </span>
                    <span className="font-semibold text-red-soft tnum">−{paiseToRupees(l.amount)}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
          </div>
        )}
        {(fds ?? []).length > 0 && (
          <div className="mb-4 break-inside-avoid">
          <Card>
            <CardHeader
              title="Fixed Deposits"
              subtitle={`${fds?.length} FD${(fds ?? []).length > 1 ? 's' : ''} · ${paiseToRupees(totalFDs)}`}
              action={
                <Link to="/wealth/loans" className="text-xs text-white/40 transition-colors hover:text-white">
                  + Manage
                </Link>
              }
            />
            <CardBody>
              <div className="space-y-2">
                {(fds ?? []).map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <Lock className="h-3 w-3 shrink-0 text-mint" />
                      <span className="truncate text-white/70">{f.name}</span>
                    </span>
                    <span className="font-semibold text-mint tnum">+{paiseToRupees(f.amount)}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
          </div>
        )}
        <div className="mb-4 break-inside-avoid">
      <Card>
        <CardHeader
          title="Action plan"
          subtitle="Your plan for this portfolio"
          action={
            <Button size="sm" onClick={handleSavePlan} loading={savingPlan}>
              Save
            </Button>
          }
        />
        <CardBody>
          {planSteps.length > 0 && (
            <div className="mb-3 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-widest text-white/40">
                {planDone}/{planSteps.length} done
              </p>
              {planSteps.map((step) => (
                <button
                  key={step.raw}
                  type="button"
                  onClick={() => togglePlanStep(step.raw, step.done)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-1 py-1 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      step.done ? 'border-mint bg-mint text-black' : 'border-white/25'
                    }`}
                  >
                    {step.done && <Check className="h-3 w-3" />}
                  </span>
                  <span className={`text-sm ${step.done ? 'text-white/35 line-through' : 'text-white/80'}`}>
                    {step.text}
                  </span>
                </button>
              ))}
            </div>
          )}
          <Field.Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="e.g. Increase SIP to ₹10k, rebalance Gold to 15%..."
          />
        </CardBody>
      </Card>
        </div>
      </div>
    </div>
  )
}
