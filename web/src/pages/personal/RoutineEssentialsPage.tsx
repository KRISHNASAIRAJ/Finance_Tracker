import { useMemo, useState } from 'react'
import {
  Bell,
  Check,
  ExternalLink,
  Heart,
  Home,
  Package,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Ellipsis,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useEssentials,
  useUpsertEssential,
  useDeleteEssential,
  ROUTINE_CATEGORIES,
  ROUTINE_STATUSES,
} from '../../hooks/data/useLists'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import { formatDate, paiseToRupees } from '../../lib/format'
import type { RoutineEssential } from '../../types'

function todayIst(): string {
  return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const STATUS_COLORS: Record<string, string> = {
  Using: '#3EE6B0',
  'Low stock': '#FFB547',
  'Need to buy': '#FF4D66',
  Finished: '#8E8E96',
}

const CATEGORY_ICONS: Record<string, typeof Sparkles> = {
  'Personal Care': Sparkles,
  Home: Home,
  Health: Heart,
  Other: Ellipsis,
}

const REPEAT_OPTIONS = [
  { value: '0', label: 'No repeat' },
  { value: '30', label: 'Monthly (30 days)' },
  { value: '45', label: 'Every 45 days' },
  { value: '60', label: 'Every 60 days' },
  { value: 'custom', label: 'Custom…' },
]

export function RoutineEssentialsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: items, isLoading } = useEssentials(userId)
  const upsert = useUpsertEssential(userId)
  const remove = useDeleteEssential(userId)

  const [filter, setFilter] = useState<string>('All')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<RoutineEssential | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [category, setCategory] = useState<string>('Personal Care')
  const [brand, setBrand] = useState('')
  const [price, setPrice] = useState('')
  const [link, setLink] = useState('')
  const [reminderDate, setReminderDate] = useState('')
  const [reminderTime, setReminderTime] = useState('09:00')
  const [repeat, setRepeat] = useState('0')
  const [customDays, setCustomDays] = useState('')
  const [status, setStatus] = useState<string>('Using')
  const [notes, setNotes] = useState('')

  const visible = useMemo(() => {
    const list = items ?? []
    const filtered = filter === 'All' ? list : list.filter((i) => i.status === filter)
    return [...filtered].sort((a, b) => {
      const rank = (s: string) => ROUTINE_STATUSES.indexOf(s as (typeof ROUTINE_STATUSES)[number])
      return rank(a.status) - rank(b.status) || a.name.localeCompare(b.name)
    })
  }, [items, filter])

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of items ?? []) m.set(i.status, (m.get(i.status) ?? 0) + 1)
    return m
  }, [items])

  const resetForm = () => {
    setEditing(null)
    setName('')
    setCategory('Personal Care')
    setBrand('')
    setPrice('')
    setLink('')
    setReminderDate('')
    setReminderTime('09:00')
    setRepeat('0')
    setCustomDays('')
    setStatus('Using')
    setNotes('')
  }

  const openCreate = () => {
    resetForm()
    setFormOpen(true)
  }

  const openEdit = (item: RoutineEssential) => {
    setEditing(item)
    setName(item.name)
    setCategory(item.category)
    setBrand(item.brand ?? '')
    setPrice(item.price ? String(item.price / 100) : '')
    setLink(item.link ?? '')
    setReminderDate(item.reminder_date ?? '')
    setReminderTime(item.reminder_time ?? '09:00')
    const presets = ['0', '30', '45', '60']
    if (presets.includes(String(item.repeat_days))) {
      setRepeat(String(item.repeat_days))
      setCustomDays('')
    } else {
      setRepeat('custom')
      setCustomDays(String(item.repeat_days || ''))
    }
    setStatus(item.status)
    setNotes(item.notes ?? '')
    setFormOpen(true)
  }

  const save = async () => {
    if (!name.trim()) {
      toast.error('Name is required')
      return
    }
    if (link.trim() && !/^https?:\/\//i.test(link.trim())) {
      toast.error('Link must start with http:// or https://')
      return
    }
    const repeatDays =
      repeat === 'custom' ? Math.max(0, parseInt(customDays, 10) || 0) : parseInt(repeat, 10) || 0
    setSaving(true)
    try {
      await upsert.mutateAsync({
        id: editing?.id,
        row: {
          name: name.trim(),
          category,
          brand: brand.trim(),
          price: price.trim() ? Math.round(parseFloat(price) * 100) || 0 : 0,
          link: link.trim() || null,
          reminder_date: reminderDate || null,
          reminder_time: reminderTime || '09:00',
          repeat_days: repeatDays,
          notes: notes.trim() || null,
          status,
        },
      })
      toast.success(editing ? 'Essential updated' : 'Essential added')
      setFormOpen(false)
    } catch {
      toast.error('Failed to save essential')
    } finally {
      setSaving(false)
    }
  }

  const markBought = async (item: RoutineEssential) => {
    const today = todayIst()
    try {
      await upsert.mutateAsync({
        id: item.id,
        row: {
          last_purchased_date: today,
          status: 'Using',
          reminder_date: item.repeat_days > 0 ? addDays(today, item.repeat_days) : item.reminder_date,
        },
      })
      toast.success(`${item.name} marked bought today`)
    } catch {
      toast.error('Failed to update item')
    }
  }

  const share = async (item: RoutineEssential) => {
    const text = item.link
      ? `${item.name} — ${item.link}`
      : `${item.name}${item.price > 0 ? ` (${paiseToRupees(item.price)})` : ''}`
    try {
      if (navigator.share) {
        await navigator.share({ title: item.name, text, url: item.link ?? undefined })
      } else {
        await navigator.clipboard.writeText(text)
        toast.success('Copied to clipboard')
      }
    } catch (e) {
      /* user dismissed the share sheet */
      const dismissed = e instanceof DOMException && e.name === 'AbortError'
      if (import.meta.env.DEV && !dismissed) console.warn('[RoutineEssentials] share failed', e)
    }
  }

  const doDelete = async () => {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting)
      toast.success('Essential deleted')
    } catch {
      toast.error('Failed to delete essential')
    }
    setDeleting(null)
  }

  const today = todayIst()

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Personal"
        title="Routine essentials"
        subtitle="The repeat-buy shelf — prices, links, and refill reminders"
        action={
          <Button size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add essential
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {['All', ...ROUTINE_STATUSES].map((s) => {
          const active = filter === s
          const color = STATUS_COLORS[s]
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'border-transparent bg-[#F2F2F4] text-[#0A0A0C]'
                  : 'border-line-soft bg-card text-[#8E8E96] hover:text-[#F2F2F4]',
              )}
            >
              {s}
              {s !== 'All' && counts.get(s) ? (
                <span className="ml-1.5 tnum" style={{ color: active ? '#0A0A0C' : color }}>
                  {counts.get(s)}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Package}
          title={filter === 'All' ? 'Your shelf is empty' : `Nothing “${filter.toLowerCase()}” right now`}
          subtitle="Add the things you rebuy — shampoo, perfume, sunscreen — and Meridian will nudge you before you run out."
          action={
            <Button size="sm" className="gap-1.5" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add essential
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visible.map((item) => {
            const color = STATUS_COLORS[item.status] ?? '#8E8E96'
            const CatIcon = CATEGORY_ICONS[item.category] ?? Package
            const dueSoon =
              item.reminder_date && item.reminder_date <= today && item.status !== 'Finished'
            return (
              <Card key={item.id} className="group p-4">
                <div className="flex items-start gap-3">
                  <span
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-tile"
                    style={{ backgroundColor: `${color}1F`, color }}
                  >
                    <CatIcon className="h-5 w-5" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-[#F2F2F4]">{item.name}</p>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ backgroundColor: `${color}24`, color }}
                      >
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#8E8E96]">
                      {[item.category, item.brand].filter(Boolean).join(' · ')}
                      {item.price > 0 ? ` · ${paiseToRupees(item.price)}` : ''}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.reminder_date && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]',
                            dueSoon
                              ? 'bg-[#FF4D66]/15 font-semibold text-[#FF4D66]'
                              : 'bg-raised text-[#8E8E96]',
                          )}
                        >
                          <Bell className="h-3 w-3" />
                          {dueSoon ? 'Due ' : ''}
                          {formatDate(item.reminder_date)} · {item.reminder_time}
                        </span>
                      )}
                      {item.repeat_days > 0 && (
                        <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-[#8E8E96]">
                          every {item.repeat_days}d
                        </span>
                      )}
                      {item.last_purchased_date && (
                        <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-[#6E6E76]">
                          bought {formatDate(item.last_purchased_date)}
                        </span>
                      )}
                    </div>
                    {item.notes && <p className="mt-2 line-clamp-2 text-xs text-[#8E8E96]">{item.notes}</p>}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
                  <button
                    onClick={() => void markBought(item)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#3EE6B0]/12 px-3 py-1.5 text-xs font-semibold text-[#3EE6B0] transition-colors hover:bg-[#3EE6B0]/20"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Bought today
                  </button>
                  {item.link && (
                    <a
                      href={item.link}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1.5 text-xs font-medium text-[#8E8E96] transition-colors hover:text-[#4DA3FF]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open link
                    </a>
                  )}
                  <button
                    onClick={() => void share(item)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1.5 text-xs font-medium text-[#8E8E96] transition-colors hover:text-[#F2F2F4]"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                  <span className="ml-auto flex gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
                    <button onClick={() => openEdit(item)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#F2F2F4]" aria-label="Edit essential">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setDeleting(item.id)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#FF4D66]" aria-label="Delete essential">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit essential' : 'Add essential'}
        subtitle="Reminder fires on your phone at the time you pick"
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>Save item</Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-4">
            <p className="app-label">Basics</p>
            <Field.Input label="Name · required" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shampoo" autoFocus />
            <div className="grid grid-cols-2 gap-3">
              <Field.Select
                label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                options={ROUTINE_CATEGORIES.map((c) => ({ value: c, label: c }))}
              />
              <Field.Input label="Brand / variant / size" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Clinic Plus (250 ml)" />
            </div>
            <Field.Input label="Price (₹)" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" inputMode="decimal" />
          </div>

          <div className="space-y-4 border-t border-line-soft pt-4">
            <p className="app-label">Product link</p>
            <Field.Input label="Link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" inputMode="url" hint="Optional. Opens in your browser." />
          </div>

          <div className="space-y-4 border-t border-line-soft pt-4">
            <p className="app-label">Reminder & repeat</p>
            <div className="grid grid-cols-2 gap-3">
              <Field.Input label="Reminder date" type="date" value={reminderDate} onChange={(e) => setReminderDate(e.target.value)} />
              <Field.Input label="Time" type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field.Select
                label="Repeat"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value)}
                options={REPEAT_OPTIONS}
              />
              {repeat === 'custom' && (
                <Field.Input label="Every (days)" value={customDays} onChange={(e) => setCustomDays(e.target.value.replace(/[^0-9]/g, ''))} placeholder="30" inputMode="numeric" />
              )}
            </div>
            {!reminderDate && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#9B8CFF]/10 px-3.5 py-3">
                <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#9B8CFF]" />
                <p className="text-[13px] leading-relaxed text-[#9B8CFF]">
                  Pick a date to set a reminder. Default time is 9:00 am.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4 border-t border-line-soft pt-4">
            <p className="app-label">Status & extra info</p>
            <Field.Select
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              options={ROUTINE_STATUSES.map((s) => ({ value: s, label: s }))}
            />
            <Field.Textarea label="Extra information" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferred seller, variant, where to buy" />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete essential"
        message="This item and its reminder will be removed."
        loading={remove.isPending}
      />
    </div>
  )
}
