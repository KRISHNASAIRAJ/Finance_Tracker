/**
 * notifications — the shared "needs attention" derivation.
 *
 * Single source of truth for the inbox list (NotificationsPage) AND the
 * Topbar bell badge, so the badge can never undercount relative to the
 * inbox it links to. Pure over the already-fetched query data.
 */
import { formatDate, paiseToRupees } from './format'

export interface Notice {
  id: string
  kind: 'Task' | 'Bill' | 'Card' | 'Essential' | 'Offer' | 'Person' | 'Medicine'
  title: string
  detail: string
  when: string // ISO date/time
  href: string
}

function istDayOffset(days: number): Date {
  const d = new Date(Date.now() + days * 86400000)
  d.setHours(23, 59, 59, 999)
  return d
}

export interface NoticeInputs {
  tasks?: Array<{ id: string; title: string; is_completed?: boolean; due_date?: string | null }> | null
  fixed?: Array<{ id: string; name: string; amount: number; billing_day: number; last_paid_month?: string | null }> | null
  cards?: Array<{ id: string; name: string; due_date?: string | null; balance?: number | null; current_outstanding?: number | null }> | null
  essentials?: Array<{ id: string; name: string; status?: string; reminder_date?: string | null; reminder_time?: string | null }> | null
  people?: Array<{ id: string; name: string; next_due_at: string }> | null
  offers?: Array<{ id: string; title: string; expires_on: string }> | null
}

export function buildNotices(input: NoticeInputs): Notice[] {
  const { tasks, fixed, cards, essentials, people, offers } = input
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
}

/** Unread notice count for badges (shared read-state ids). */
export function countUnreadNotices(notices: Notice[], readIds: Set<string>): number {
  return notices.filter((n) => !readIds.has(n.id)).length
}
