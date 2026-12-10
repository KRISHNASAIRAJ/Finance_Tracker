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
import { formatDate } from '../../lib/format'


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
import { buildNotices, type Notice } from '../../lib/notifications'

export function NotificationsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: tasks, isLoading: t1 } = useTasks(userId)
  const { data: fixed, isLoading: t2 } = useFixedExpenses(userId)
  const { data: cards, isLoading: t3 } = useCreditCards(userId)
  const { data: essentials, isLoading: t4 } = useEssentials(userId)
  const { data: people, isLoading: t5 } = usePeople(userId)
  const { data: offers, isLoading: t6 } = useOffers(userId)

  const [readIds, setReadIds] = useState<Set<string>>(loadReadIds)

  const persist = (next: Set<string>) => {
    setReadIds(next)
    saveReadIds(next)
  }

  const notices = useMemo<Notice[]>(
    () => buildNotices({ tasks, fixed, cards, essentials, people, offers }),
    [tasks, fixed, cards, essentials, people, offers],
  )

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
          <p className="truncate text-sm font-medium text-[#F2F2F4]" title={n.title}>{n.title}</p>
          <p className="truncate text-xs text-[#8E8E96]" title={n.detail}>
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

  const isLoading = t1 || t2 || t3 || t4 || t5 || t6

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
