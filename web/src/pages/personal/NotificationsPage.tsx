import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, ChevronRight, Eraser } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTasks } from '../../hooks/data/useTasks'
import { useFixedExpenses } from '../../hooks/data/useFixedExpenses'
import { useCreditCards } from '../../hooks/data/useCreditCards'
import { useEssentials } from '../../hooks/data/useLists'
import { usePeople } from '../../hooks/data/usePeopleHealth'
import { useOffers } from '../../hooks/data/useOffers'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { cn } from '../../lib/utils'
import { formatDate, paiseToRupees } from '../../lib/format'

interface Notice {
  id: string
  kind: 'Task' | 'Bill' | 'Card' | 'Essential' | 'Offer' | 'Person' | 'Medicine'
  title: string
  detail: string
  when: string // ISO date/time
  href: string
}

const KIND_COLORS: Record<Notice['kind'], string> = {
  Task: '#FF4D66',
  Bill: '#FFB547',
  Card: '#4DA3FF',
  Essential: '#9B8CFF',
  Offer: '#3EE6B0',
  Person: '#4DA3FF',
  Medicine: '#FF4D66',
}

import { loadReadIds, saveReadIds } from '../../lib/notificationsRead'

function istDayOffset(days: number): Date {
  const d = new Date(Date.now() + days * 86400000)
  d.setHours(23, 59, 59, 999)
  return d
}

export function NotificationsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: tasks, isLoading: t1 } = useTasks(userId)
  const { data: fixed } = useFixedExpenses(userId)
  const { data: cards } = useCreditCards(userId)
  const { data: essentials } = useEssentials(userId)
  const { data: people } = usePeople(userId)
  const { data: offers } = useOffers(userId)

  const [readIds, setReadIds] = useState<Set<string>>(loadReadIds)

  const persist = (next: Set<string>) => {
    setReadIds(next)
    saveReadIds(next)
  }

  const notices = useMemo<Notice[]>(() => {
    const out: Notice[] = []
    const now = Date.now()
    const in7d = istDayOffset(7).getTime()

    for (const t of tasks ?? []) {
      if (t.is_completed || !t.due_date) continue
      const due = new Date(t.due_date).getTime()
      if (due <= in7d) {
        out.push({
          id: `task-${t.id}`,
          kind: 'Task',
          title: t.title,
          detail: due < now ? 'Overdue' : 'Due soon',
          when: t.due_date,
          href: `/tasks/${t.id}`,
        })
      }
    }

    const nowDate = new Date()
    for (const f of fixed ?? []) {
      if (f.last_paid_month) {
        const [y, m] = f.last_paid_month.split('-').map(Number)
        const paidThisMonth = y === nowDate.getFullYear() && m === nowDate.getMonth() + 1
        if (paidThisMonth) continue
      }
      const due = new Date(nowDate.getFullYear(), nowDate.getMonth(), Math.min(f.billing_day, 28))
      if (due.getTime() <= in7d) {
        out.push({
          id: `fixed-${f.id}`,
          kind: 'Bill',
          title: f.name,
          detail: `${paiseToRupees(f.amount)} · due day ${f.billing_day}`,
          when: due.toISOString(),
          href: '/finance/fixed',
        })
      }
    }

    for (const c of cards ?? []) {
      const outstanding = c.balance ?? c.current_outstanding ?? 0
      if (!c.due_date || outstanding <= 0) continue
      const due = new Date(c.due_date).getTime()
      if (due <= in7d) {
        out.push({
          id: `card-${c.id}`,
          kind: 'Card',
          title: `${c.name} bill`,
          detail: `${paiseToRupees(outstanding)} outstanding`,
          when: c.due_date,
          href: `/finance/cards/${c.id}`,
        })
      }
    }

    for (const e of essentials ?? []) {
      if (!e.reminder_date || e.status === 'Finished') continue
      if (e.reminder_date <= nowDate.toISOString().slice(0, 10)) {
        out.push({
          id: `essential-${e.id}`,
          kind: 'Essential',
          title: e.name,
          detail: e.status === 'Low stock' || e.status === 'Need to buy' ? e.status : 'Refill reminder',
          when: `${e.reminder_date}T${e.reminder_time ?? '09:00'}:00`,
          href: '/more/essentials',
        })
      }
    }

    for (const p of people ?? []) {
      const due = new Date(p.next_due_at).getTime()
      if (due <= now) {
        out.push({
          id: `person-${p.id}`,
          kind: 'Person',
          title: `Say hello to ${p.name}`,
          detail: 'Keep-in-touch cadence due',
          when: p.next_due_at,
          href: '/more/people',
        })
      }
    }

    for (const o of offers ?? []) {
      const exp = new Date(`${o.expires_on}T23:59:59`).getTime()
      if (exp >= now && exp <= now + 3 * 86400000) {
        out.push({
          id: `offer-${o.id}`,
          kind: 'Offer',
          title: o.title,
          detail: `Expires ${formatDate(o.expires_on)}`,
          when: `${o.expires_on}T23:59:59`,
          href: '/more/offers',
        })
      }
    }

    return out.sort((a, b) => new Date(a.when).getTime() - new Date(b.when).getTime())
  }, [tasks, fixed, cards, essentials, people, offers])

  const unread = notices.filter((n) => !readIds.has(n.id))
  const todayCutoff = new Date()
  todayCutoff.setHours(23, 59, 59, 999)
  const today = unread.filter((n) => new Date(n.when).getTime() <= todayCutoff.getTime())
  const later = unread.filter((n) => new Date(n.when).getTime() > todayCutoff.getTime())

  const readItems = notices.filter((n) => readIds.has(n.id))

  const markAllRead = () => persist(new Set(notices.map((n) => n.id)))
  const clearRead = () => persist(new Set())

  const renderNotice = (n: Notice, isRead = false) => {
    const color = KIND_COLORS[n.kind]
    return (
      <Link
        key={n.id}
        to={n.href}
        onClick={() => persist(new Set(readIds).add(n.id))}
        className={cn(
          'group flex items-center gap-3 rounded-2xl border border-line-soft bg-card px-4 py-3.5 transition-all hover:border-checkbox',
          isRead && 'opacity-50 saturate-50 hover:opacity-75',
        )}
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile text-[11px] font-bold"
          style={{ backgroundColor: `${color}1F`, color }}
        >
          {n.kind.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[#F2F2F4]">{n.title}</p>
          <p className="truncate text-xs text-[#8E8E96]">
            {n.detail} · {formatDate(n.when)}
          </p>
        </div>
        {isRead ? (
          <CheckCheck className="h-4 w-4 shrink-0 text-[#3EE6B0]" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-[#55555C] transition-transform group-hover:translate-x-0.5" />
        )}
      </Link>
    )
  }

  const isLoading = t1

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        subtitle={`${unread.length} unread · ${readItems.length} read · derived live from your tasks, bills, cards, and lists`}
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={markAllRead} disabled={unread.length === 0}>
              <CheckCheck className="h-4 w-4" /> Read all
            </Button>
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={clearRead} disabled={readIds.size === 0}>
              <Eraser className="h-4 w-4" /> Reset
            </Button>
          </div>
        }
      />

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : notices.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="All clear"
          subtitle="No overdue tasks, bills, refill reminders, or expiring offers. New items appear here the moment the phone syncs them."
        />
      ) : (
        <div className="space-y-6">
          {unread.length === 0 && (
            <p className="flex items-center gap-2 rounded-2xl border border-[#3EE6B0]/25 bg-[#3EE6B0]/8 px-4 py-3 text-sm text-[#3EE6B0]">
              <CheckCheck className="h-4 w-4 shrink-0" /> All caught up — everything below is read.
            </p>
          )}
          {today.length > 0 && (
            <div className="space-y-2.5">
              <p className="app-label">Today ({today.length})</p>
              {today.map((n) => renderNotice(n))}
            </div>
          )}
          {later.length > 0 && (
            <div className="space-y-2.5">
              <p className="app-label">Coming up ({later.length})</p>
              {later.map((n) => renderNotice(n))}
            </div>
          )}
          {readItems.length > 0 && (
            <div className="space-y-2.5">
              <p className="app-label">Read ({readItems.length})</p>
              {readItems.map((n) => renderNotice(n, true))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
