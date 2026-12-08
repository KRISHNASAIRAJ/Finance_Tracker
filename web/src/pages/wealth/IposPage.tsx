import { useMemo, useState } from 'react'
import { CalendarDays, Check, ChevronRight, RefreshCw, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useClearIpoDecision,
  useIpoDecisions,
  useIpoFeed,
  useIpoMarket,
  useSaveIpoDecision,
  type IpoDecisionRow,
  type IpoDecisionStatus,
} from '../../hooks/data/useIpos'
import { ipoStatusOf, todayIst, type Ipo, type IpoStatus } from '../../lib/ipoFeed'
import { formatDate, paiseToRupees } from '../../lib/format'
import { PageHeader, Skeleton, EmptyState } from '../../components/ui/Shared'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { toast } from '../../components/ui/Toast'
import { IpoDetailModal } from '../../components/wealth/IpoDetailModal'

type Filter = 'active' | 'applied' | 'ignored'

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'active', label: 'Active' },
  { key: 'applied', label: 'Applied' },
  { key: 'ignored', label: 'Ignored' },
]

const STATUS_ORDER: Record<IpoStatus, number> = { open: 0, upcoming: 1, awaiting: 2, listed: 3 }

function groupTitle(status: IpoStatus): string {
  if (status === 'open') return 'Open now'
  if (status === 'upcoming') return 'Upcoming'
  if (status === 'awaiting') return 'Awaiting allotment'
  return 'Listed'
}

function badgeOf(status: IpoStatus, closesToday: boolean): { text: string; hot: boolean } {
  if (status === 'open') return { text: closesToday ? 'CLOSES TODAY' : 'OPEN', hot: true }
  if (status === 'upcoming') return { text: 'UPCOMING', hot: false }
  if (status === 'awaiting') return { text: 'AWAITING', hot: false }
  return { text: 'LISTED', hot: false }
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[9px] font-semibold uppercase tracking-widest text-white/30">{label}</p>
      <p className="mt-0.5 truncate text-[13px] font-medium text-white/85">{value}</p>
    </div>
  )
}

function ActionButton({
  children,
  onClick,
  variant = 'outline',
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  variant?: 'primary' | 'outline' | 'ghost'
  disabled?: boolean
}) {
  const cls =
    variant === 'primary'
      ? 'bg-[#EB0028] text-white hover:bg-[#c90022]'
      : variant === 'outline'
        ? 'border border-white/15 text-white hover:bg-white/5'
        : 'text-white/40 hover:text-white'
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${cls}`}
    >
      {children}
    </button>
  )
}

export function IposPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: feed, isLoading, isError, refetch, isFetching } = useIpoFeed()
  const { data: market } = useIpoMarket(feed ?? [])
  const { data: decisions } = useIpoDecisions(userId)
  const save = useSaveIpoDecision(userId)
  const clear = useClearIpoDecision(userId)
  const [filter, setFilter] = useState<Filter>('active')
  const [detail, setDetail] = useState<Ipo | null>(null)
  const today = todayIst()

  const decisionByIpo = useMemo(() => {
    const map = new Map<string, IpoDecisionRow>()
    for (const d of decisions ?? []) map.set(d.ipo_id, d)
    return map
  }, [decisions])

  const rows = useMemo(() => {
    const withStatus = (feed ?? []).map((ipo) => ({ ipo, status: ipoStatusOf(ipo, today) }))
    const kept = withStatus.filter(({ ipo, status }) => {
      const decision = decisionByIpo.get(ipo.id)
      if (filter === 'active') return !decision && status !== 'listed'
      if (filter === 'applied')
        return (
          decision?.status === 'applied' ||
          decision?.status === 'allotted' ||
          decision?.status === 'not_allotted'
        )
      return decision?.status === 'not_interested'
    })
    kept.sort((a, b) => {
      const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
      if (byStatus !== 0) return byStatus
      const aDate = a.status === 'upcoming' ? a.ipo.openDate : a.ipo.closeDate
      const bDate = b.status === 'upcoming' ? b.ipo.openDate : b.ipo.closeDate
      return aDate.localeCompare(bDate)
    })
    return kept
  }, [feed, decisionByIpo, filter, today])

  const groups = useMemo(() => {
    const out: Array<{ status: IpoStatus; items: Ipo[] }> = []
    for (const row of rows) {
      const last = out[out.length - 1]
      if (last && last.status === row.status) last.items.push(row.ipo)
      else out.push({ status: row.status, items: [row.ipo] })
    }
    return out
  }, [rows])

  const openCount = (feed ?? []).filter((ipo) => ipoStatusOf(ipo, today) === 'open').length

  const decide = async (ipo: Ipo, status: IpoDecisionStatus) => {
    try {
      await save.mutateAsync({ ipo, status, existingId: decisionByIpo.get(ipo.id)?.id })
      toast.success('Decision saved')
    } catch {
      toast.error('Could not save the decision')
    }
  }

  const undo = async (ipo: Ipo) => {
    const row = decisionByIpo.get(ipo.id)
    if (!row) return
    try {
      await clear.mutateAsync(row.id)
      toast.success('Decision cleared')
    } catch {
      toast.error('Could not clear the decision')
    }
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        title="IPOs"
        subtitle={`${openCount} open · mainboard · 1 lot per application`}
        action={
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => refetch()} loading={isFetching}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
              filter === f.key
                ? 'bg-[#EB0028] text-white'
                : 'bg-raised text-white/40 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : isError ? (
        <EmptyState
          icon={X}
          title="Could not load the IPO list"
          subtitle="Check your connection and retry."
          action={
            <Button size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          }
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Check}
          title={filter === 'active' ? 'Nothing pending' : 'Nothing here yet'}
          subtitle={
            filter === 'active'
              ? 'Every listed IPO has a decision.'
              : 'Decisions you make show up in this tab.'
          }
        />
      ) : (
        groups.map((group) => (
          <div key={group.status} className="space-y-3">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-white/40">
              <ChevronRight className="h-3 w-3 text-[#EB0028]" />
              {groupTitle(group.status)}
            </h2>
            {group.items.map((ipo) => {
              const decision = decisionByIpo.get(ipo.id)
              const status = ipoStatusOf(ipo, today)
              const badge = badgeOf(status, status === 'open' && ipo.closeDate === today)
              const showOutcome =
                decision?.status === 'applied' && !!ipo.allotmentDate && today >= ipo.allotmentDate
              const m = market?.[ipo.id]
              const showMarket =
                status !== 'listed' && !!m && (m.gmp !== null || m.subscription?.total != null)
              return (
                <Card key={ipo.id} className="p-5" onClick={() => setDetail(ipo)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white/90">{ipo.name}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[#EB0028]">
                          Mainboard
                        </span>
                        {ipo.symbol && <span className="text-[10px] text-white/30">{ipo.symbol}</span>}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-tag px-2 py-0.5 text-[9px] font-semibold tracking-wider ${
                        badge.hot ? 'bg-[#EB0028]/15 text-[#FF7A7A]' : 'bg-white/5 text-white/35'
                      }`}
                    >
                      {badge.text}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <Meta label="Price band" value={ipo.priceBand || 'TBA'} />
                    <Meta label="Lot" value={ipo.lotSize !== null ? `${ipo.lotSize} sh` : 'TBA'} />
                    <Meta
                      label="1 lot"
                      value={
                        ipo.minInvestmentPaise !== null ? paiseToRupees(ipo.minInvestmentPaise) : 'TBA'
                      }
                    />
                  </div>

                  <div className="mt-3 flex items-center gap-1.5 text-[11px] text-white/35">
                    <CalendarDays className="h-3 w-3" />
                    {formatDate(ipo.openDate)} – {formatDate(ipo.closeDate)} · Allotment{' '}
                    {ipo.allotmentDate ? formatDate(ipo.allotmentDate) : 'TBA'}
                  </div>

                  {showMarket && (
                    <div className="mt-3 flex items-center gap-5 border-t border-white/5 pt-3">
                      <div>
                        <p className="text-[9px] font-semibold uppercase tracking-widest text-white/30">
                          GMP
                        </p>
                        <p className="mt-0.5 text-[13px] font-semibold text-[#FF7A7A]">
                          {m!.gmp !== null
                            ? `${m!.gmp > 0 ? '+' : ''}₹${m!.gmp.toLocaleString('en-IN')}`
                            : '--'}
                          {m!.gmpPct !== null
                            ? ` (${m!.gmpPct > 0 ? '+' : ''}${m!.gmpPct}%)`
                            : ''}
                        </p>
                      </div>
                      {m!.subscription?.total != null && (
                        <div>
                          <p className="text-[9px] font-semibold uppercase tracking-widest text-white/30">
                            Subscribed
                          </p>
                          <p className="mt-0.5 text-[13px] font-semibold text-white/85">
                            {m!.subscription.total}×
                          </p>
                        </div>
                      )}
                      <ChevronRight className="ml-auto h-3.5 w-3.5 text-white/20" />
                    </div>
                  )}

                  <div
                    className="mt-4 flex flex-wrap items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!decision && (
                      <>
                        <ActionButton variant="primary" onClick={() => decide(ipo, 'applied')}>
                          <Check className="h-3 w-3" /> Applied · 1 lot
                        </ActionButton>
                        <ActionButton variant="ghost" onClick={() => decide(ipo, 'not_interested')}>
                          Not interested
                        </ActionButton>
                      </>
                    )}
                    {decision?.status === 'applied' && (
                      <>
                        <span className="rounded-full bg-[#EB0028] px-3 py-1 text-[10px] font-semibold text-white">
                          APPLIED · 1 LOT
                        </span>
                        {showOutcome ? (
                          <>
                            <ActionButton variant="primary" onClick={() => decide(ipo, 'allotted')}>
                              Allotted
                            </ActionButton>
                            <ActionButton onClick={() => decide(ipo, 'not_allotted')}>
                              Not allotted
                            </ActionButton>
                          </>
                        ) : (
                          <ActionButton variant="ghost" onClick={() => undo(ipo)}>
                            Undo
                          </ActionButton>
                        )}
                      </>
                    )}
                    {decision?.status === 'not_interested' && (
                      <>
                        <span className="rounded-full bg-white/5 px-3 py-1 text-[10px] font-semibold text-white/40">
                          NOT INTERESTED
                        </span>
                        <ActionButton variant="ghost" onClick={() => undo(ipo)}>
                          Undo
                        </ActionButton>
                      </>
                    )}
                    {(decision?.status === 'allotted' || decision?.status === 'not_allotted') && (
                      <>
                        <span className="rounded-full bg-white/5 px-3 py-1 text-[10px] font-semibold text-white/40">
                          {decision.status === 'allotted' ? 'ALLOTTED' : 'NOT ALLOTTED'}
                        </span>
                        <ActionButton variant="ghost" onClick={() => undo(ipo)}>
                          Reset
                        </ActionButton>
                      </>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        ))
      )}

      <p className="pt-2 text-center text-[10px] text-white/20">
        IPO data: rahulgokhale.in · NSE / BSE / SEBI filings · GMP & subscription: investorgain.com
      </p>

      <IpoDetailModal
        ipo={detail}
        status={detail ? ipoStatusOf(detail, today) : 'open'}
        market={detail ? market?.[detail.id] : undefined}
        onClose={() => setDetail(null)}
      />
    </div>
  )
}
