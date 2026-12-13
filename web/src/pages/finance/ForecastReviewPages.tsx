import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, TrendingDown, TrendingUp } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTransactions } from '../../hooks/data/useTransactions'
import { useBankAccounts } from '../../hooks/data/useBankAccounts'
import { useFixedExpenses } from '../../hooks/data/useFixedExpenses'
import { useCreditCards } from '../../hooks/data/useCreditCards'
import { useExpectedIncomes } from '../../hooks/data/useMisc'
import { PageHeader, Skeleton, StatCard } from '../../components/ui/Shared'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { TrendArea, TrendBars } from '../../components/charts/Charts'
import { formatDate, paiseToRupees, paiseToRupeesCompact } from '../../lib/format'
import { getCategory } from '../../lib/categoryMap'
import type { Transaction } from '../../types'

function addDaysISO(from: Date, days: number): string {
  const d = new Date(from)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * CashFlowForecastPage — projects the bank balance 90 days out from
 * expected incomes (+), fixed expenses on their monthly billing day (−),
 * and credit-card bills at their due dates (−). Mirrors the mobile
 * CashFlowForecast screen's inputs (expected income + fixed expenses).
 */
export function CashFlowForecastPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: accounts, isLoading } = useBankAccounts(userId)
  const { data: incomes } = useExpectedIncomes(userId)
  const { data: fixed } = useFixedExpenses(userId)
  const { data: cards } = useCreditCards(userId)

  const { series, events, lowest, in90 } = useMemo(() => {
    const startBalance = (accounts ?? []).reduce((s, a) => s + (a.amount ?? 0), 0)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const horizon = 90

    interface Ev {
      date: string
      label: string
      amount: number // signed paise
      kind: 'in' | 'out'
    }
    const evs: Ev[] = []

    for (const inc of incomes ?? []) {
      const d = new Date(inc.date)
      const offset = Math.floor((d.getTime() - today.getTime()) / 86400000)
      if (offset >= 0 && offset <= horizon) {
        evs.push({ date: inc.date.slice(0, 10), label: inc.notes || inc.name, amount: inc.amount, kind: 'in' })
      }
    }

    for (const f of fixed ?? []) {
      const cursor = new Date(today.getFullYear(), today.getMonth(), Math.min(f.billing_day, 28))
      // If this month's billing day already passed AND it was paid, skip it.
      for (let m = 0; m < 4; m++) {
        const due = new Date(cursor.getFullYear(), cursor.getMonth() + m, Math.min(f.billing_day, 28))
        const offset = Math.floor((due.getTime() - today.getTime()) / 86400000)
        if (offset < 0) continue
        if (offset > horizon) break
        const monthKey = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}`
        if (f.starts_on && due.getTime() < new Date(f.starts_on).getTime()) continue // not started yet
        if (m === 0 && f.last_paid_month === monthKey) continue
        evs.push({
          date: due.toISOString().slice(0, 10),
          label: f.name,
          amount: -f.amount,
          kind: 'out',
        })
      }
    }

    for (const c of cards ?? []) {
      const outstanding = c.balance ?? c.current_outstanding ?? 0
      if (!c.due_date || outstanding <= 0) continue
      const due = new Date(c.due_date)
      const offset = Math.floor((due.getTime() - today.getTime()) / 86400000)
      if (offset >= 0 && offset <= horizon) {
        evs.push({
          date: due.toISOString().slice(0, 10),
          label: `${c.name} bill`,
          amount: -outstanding,
          kind: 'out',
        })
      }
    }

    evs.sort((a, b) => a.date.localeCompare(b.date))

    // Checkpoint every 3 days: balance = start + all events up to that day.
    // (Event dates are IST days; string compare on YYYY-MM-DD is exact.)
    const points: Array<{ label: string; value: number }> = [
      { label: 'Today', value: startBalance },
    ]
    let running = startBalance
    let low = startBalance
    for (let i = 3; i <= horizon; i += 3) {
      const day = addDaysISO(today, i)
      running = startBalance + evs.filter((e) => e.date <= day).reduce((s, e) => s + e.amount, 0)
      low = Math.min(low, running)
      points.push({ label: formatDate(day), value: running })
    }

    return { series: points, events: evs.slice(0, 24), lowest: low, in90: running }
  }, [accounts, incomes, fixed, cards])

  const startBalance = (accounts ?? []).reduce((s, a) => s + (a.amount ?? 0), 0)

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Finance"
        title="Cash-flow forecast"
        subtitle="Next 90 days: expected income vs fixed bills and card dues, projected on your bank balance"
        action={
          <Link to="/finance/fixed" className="text-xs font-medium text-text-dim transition-colors hover:text-text">
            Manage fixed expenses →
          </Link>
        }
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Bank balance today" value={paiseToRupees(startBalance)} />
            <StatCard label="Projected in 90 days" value={paiseToRupees(in90)} color={in90 >= 0 ? '#3EE6B0' : '#FF4D66'} />
            <StatCard label="Lowest point" value={paiseToRupees(lowest)} color={lowest >= 0 ? '#8E8E96' : '#FF4D66'} />
            <StatCard label="Scheduled events" value={events.length} />
          </div>

          <Card>
            <CardHeader title="Projected balance" subtitle="Bank balance + scheduled income − bills & card dues" />
            <CardBody>
              <TrendArea
                data={series}
                height={220}
                color={in90 >= startBalance ? '#3EE6B0' : '#FF4D66'}
                formatter={paiseToRupeesCompact}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Upcoming events" subtitle="What moves the balance, in date order" />
            <CardBody className="space-y-0 px-0 py-0">
              {events.length === 0 && (
                <p className="px-5 py-8 text-center text-sm text-text-faint">
                  Nothing scheduled in the next 90 days — add expected income or fixed expenses to see a forecast.
                </p>
              )}
              {events.map((e, i) => (
                <div key={`${e.date}-${e.label}-${i}`} className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-0">
                  {e.kind === 'in' ? (
                    <ArrowDownLeft className="h-4 w-4 shrink-0 text-mint" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-red-soft" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-text">{e.label}</p>
                    <p className="text-xs text-text-faint">{formatDate(e.date)}</p>
                  </div>
                  <span className={`text-sm font-semibold tnum ${e.kind === 'in' ? 'text-mint' : 'text-red-soft'}`}>
                    {e.kind === 'in' ? '+' : '−'}
                    {paiseToRupees(Math.abs(e.amount))}
                  </span>
                </div>
              ))}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  )
}

/**
 * WeeklyReviewPage — last 7 days vs the 7 before: spend, income, top
 * categories and biggest transactions. Local computation over the same
 * transactions table the phone syncs.
 */
export function WeeklyReviewPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: txns, isLoading } = useTransactions(userId)

  const review = useMemo(() => {
    const now = Date.now()
    const day = 86400000
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const isSpend = (t: Transaction) => spendTypes.has(t.type)
    const inRange = (t: { date: string }, from: number, to: number) => {
      const ts = new Date(t.date).getTime()
      return ts >= from && ts < to
    }
    const thisStart = now - 7 * day
    const prevStart = now - 14 * day
    const thisWeek = (txns ?? []).filter((t) => inRange(t, thisStart, now))
    const prevWeek = (txns ?? []).filter((t) => inRange(t, prevStart, thisStart))

    const spendOf = (list: typeof thisWeek) => list.filter(isSpend).reduce((s, t) => s + t.amount, 0)
    const incomeOf = (list: typeof thisWeek) =>
      list.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)

    const spend = spendOf(thisWeek)
    const prevSpend = spendOf(prevWeek)
    const income = incomeOf(thisWeek)
    const deltaPct = prevSpend > 0 ? Math.round(((spend - prevSpend) / prevSpend) * 100) : null

    const catMap = new Map<string, number>()
    for (const t of thisWeek.filter(isSpend)) catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.amount)
    const topCats = [...catMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)

    const biggest = [...thisWeek.filter(isSpend)].sort((a, b) => b.amount - a.amount).slice(0, 5)

    const daily: Array<{ label: string; value: number }> = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * day)
      const key = d.toISOString().slice(0, 10)
      const total = thisWeek
        .filter((t) => isSpend(t) && t.date.slice(0, 10) === key)
        .reduce((s, t) => s + t.amount, 0)
      daily.push({
        label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        value: total,
      })
    }

    return { spend, prevSpend, income, deltaPct, topCats, biggest, daily }
  }, [txns])

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Finance"
        title="Weekly review"
        subtitle="The last 7 days vs the 7 before them"
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Spent this week" value={paiseToRupees(review.spend)} />
            <StatCard
              label="vs last week"
              value={
                review.deltaPct === null
                  ? '—'
                  : `${review.deltaPct > 0 ? '+' : ''}${review.deltaPct}%`
              }
              color={
                review.deltaPct === null
                  ? undefined
                  : review.deltaPct <= 0
                    ? '#3EE6B0'
                    : '#FF4D66'
              }
            />
            <StatCard label="Income" value={paiseToRupees(review.income)} color="#3EE6B0" />
            <StatCard
              label="Net"
              value={paiseToRupees(review.income - review.spend)}
              color={review.income - review.spend >= 0 ? '#3EE6B0' : '#FF4D66'}
            />
          </div>

          <Card>
            <CardHeader
              title="Daily spend"
              subtitle="Last 7 days"
              action={
                review.deltaPct !== null && review.deltaPct > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red/15 px-2.5 py-1 text-[11px] font-semibold text-red-soft">
                    <TrendingUp className="h-3 w-3" /> Up {review.deltaPct}%
                  </span>
                ) : review.deltaPct !== null && review.deltaPct < 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#0E2A22] px-2.5 py-1 text-[11px] font-semibold text-mint">
                    <TrendingDown className="h-3 w-3" /> Down {Math.abs(review.deltaPct)}%
                  </span>
                ) : undefined
              }
            />
            <CardBody>
              <TrendBars data={review.daily} height={180} color="#9B8CFF" formatter={paiseToRupeesCompact} />
            </CardBody>
          </Card>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Top categories" />
              <CardBody className="space-y-3">
                {review.topCats.length === 0 && (
                  <p className="py-4 text-center text-sm text-text-faint">No spending this week</p>
                )}
                {review.topCats.map(([cat, amount]) => {
                  const meta = getCategory(cat)
                  const pct = review.spend > 0 ? Math.round((amount / review.spend) * 100) : 0
                  return (
                    <div key={cat}>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                        <span className="flex-1 truncate text-text">{cat}</span>
                        <span className="font-semibold text-text tnum">{paiseToRupees(amount)}</span>
                        <span className="w-10 text-right text-xs text-text-faint tnum">{pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-track">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: meta.color }} />
                      </div>
                    </div>
                  )
                })}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Biggest transactions" />
              <CardBody className="space-y-0 px-0 py-0">
                {review.biggest.length === 0 && (
                  <p className="px-5 py-8 text-center text-sm text-text-faint">Nothing logged this week yet</p>
                )}
                {review.biggest.map((t) => (
                  <div key={t.id} className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-0">
                    <CalendarDays className="h-4 w-4 shrink-0 text-text-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-text">{t.notes || t.category}</p>
                      <p className="text-xs text-text-faint">
                        {t.category} · {formatDate(t.date)}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-text tnum">−{paiseToRupees(t.amount)}</span>
                  </div>
                ))}
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
