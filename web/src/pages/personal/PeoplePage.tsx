import { useMemo, useState } from 'react'
import { Check, Mail, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  usePeople,
  useUpsertPerson,
  useDeletePerson,
  cadenceDays,
  nextDueAfter,
} from '../../hooks/data/usePeopleHealth'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import { formatDate } from '../../lib/format'
import type { Person } from '../../types'

function todayStart(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function dueLabel(person: Person): { text: string; tone: 'overdue' | 'today' | 'soon' | 'later' } {
  const days = Math.floor((new Date(person.next_due_at).setHours(0, 0, 0, 0) - todayStart()) / 86400000)
  if (days < 0) return { text: days === -1 ? 'Overdue by 1 day' : `Overdue by ${-days} days`, tone: 'overdue' }
  if (days === 0) return { text: 'Due today', tone: 'today' }
  if (days === 1) return { text: 'Due tomorrow', tone: 'soon' }
  if (days <= 7) return { text: `Due in ${days} days`, tone: 'soon' }
  return { text: `Due ${formatDate(person.next_due_at)}`, tone: 'later' }
}

const TONE_CLS: Record<string, string> = {
  overdue: 'bg-[#EB0028]/15 text-[#FF4D66]',
  today: 'bg-[#FFB547]/15 text-[#FFB547]',
  soon: 'bg-raised text-[#8E8E96]',
  later: 'bg-raised text-[#8E8E96]',
}

const CADENCE_OPTIONS = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'days_45', label: 'Every 45 days' },
  { value: 'custom', label: 'Custom interval' },
]

export function PeoplePage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: people, isLoading } = usePeople(userId)
  const upsert = useUpsertPerson(userId)
  const remove = useDeletePerson(userId)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Person | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [cadence, setCadence] = useState('monthly')
  const [intervalDays, setIntervalDays] = useState('')
  const [notes, setNotes] = useState('')

  const dueNow = useMemo(
    () => (people ?? []).filter((p) => new Date(p.next_due_at).getTime() <= todayStart() + 86400000).length,
    [people],
  )

  const resetForm = () => {
    setEditing(null)
    setName('')
    setPhone('')
    setEmail('')
    setCadence('monthly')
    setIntervalDays('')
    setNotes('')
  }

  const openCreate = () => {
    resetForm()
    setFormOpen(true)
  }

  const openEdit = (person: Person) => {
    setEditing(person)
    setName(person.name)
    setPhone(person.phone ?? '')
    setEmail(person.email ?? '')
    setCadence(person.cadence)
    setIntervalDays(person.interval_days ? String(person.interval_days) : '')
    setNotes(person.notes ?? '')
    setFormOpen(true)
  }

  const save = async () => {
    if (!name.trim()) {
      toast.error('Name is required')
      return
    }
    const days = cadence === 'custom' ? Math.max(1, parseInt(intervalDays, 10) || 30) : cadenceDays(cadence)
    setSaving(true)
    try {
      await upsert.mutateAsync({
        id: editing?.id,
        row: {
          name: name.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          cadence,
          interval_days: cadence === 'custom' ? days : null,
          notes: notes.trim() || null,
          next_due_at: editing?.next_due_at ?? nextDueAfter(cadence, days, new Date(Date.now() - (cadence === 'custom' ? days : cadenceDays(cadence)) * 86400000 + 60000)),
        },
      })
      toast.success(editing ? 'Person updated' : 'Person added — due in one cadence')
      setFormOpen(false)
    } catch {
      toast.error('Failed to save person')
    } finally {
      setSaving(false)
    }
  }

  const markContacted = async (person: Person) => {
    try {
      await upsert.mutateAsync({
        id: person.id,
        row: {
          last_contacted_at: new Date().toISOString(),
          next_due_at: nextDueAfter(person.cadence, person.interval_days),
        },
      })
      toast.success(`Said hello to ${person.name} — next in ${cadenceDays(person.cadence, person.interval_days)} days`)
    } catch {
      toast.error('Failed to update')
    }
  }

  const doDelete = async () => {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting)
      toast.success('Person removed')
    } catch {
      toast.error('Failed to delete')
    }
    setDeleting(null)
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Personal"
        title="People"
        subtitle={
          dueNow > 0
            ? `${dueNow} due a hello now · sorted by who is most overdue`
            : 'Sorted by who is most overdue for a hello'
        }
        action={
          <Button size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add person
          </Button>
        }
      />

      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : (people ?? []).length === 0 ? (
        <EmptyState
          icon={Users}
          title="No people yet"
          subtitle="Add the people you want to stay in touch with and how often — Meridian keeps the cadence and nudges you on the phone."
          action={
            <Button size="sm" className="gap-1.5" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add person
            </Button>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {(people ?? []).map((person) => {
            const due = dueLabel(person)
            return (
              <Card key={person.id} className="group px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#4DA3FF]/12 text-sm font-semibold text-[#4DA3FF]">
                    {person.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#F2F2F4]">{person.name}</p>
                      <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-semibold', TONE_CLS[due.tone])}>
                        {due.text}
                      </span>
                      <span className="text-[11px] text-[#6E6E76]">
                        every {cadenceDays(person.cadence, person.interval_days)}d
                        {person.last_contacted_at ? ` · last ${formatDate(person.last_contacted_at)}` : ''}
                      </span>
                    </div>
                    {person.notes && <p className="mt-0.5 truncate text-xs text-[#8E8E96]">{person.notes}</p>}
                  </div>
                  {person.phone && (
                    <a href={`tel:${person.phone}`} className="rounded-lg p-2 text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#3EE6B0]" aria-label={`Call ${person.name}`}>
                      <Phone className="h-4 w-4" />
                    </a>
                  )}
                  {person.email && (
                    <a href={`mailto:${person.email}`} className="rounded-lg p-2 text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#4DA3FF]" aria-label={`Email ${person.name}`}>
                      <Mail className="h-4 w-4" />
                    </a>
                  )}
                  <button
                    onClick={() => void markContacted(person)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#3EE6B0]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[#3EE6B0] transition-colors hover:bg-[#3EE6B0]/20"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> Contacted
                  </button>
                  <span className="flex shrink-0 gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
                    <button onClick={() => openEdit(person)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#F2F2F4]" aria-label="Edit person">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => setDeleting(person.id)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#FF4D66]" aria-label="Delete person">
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
        title={editing ? 'Edit person' : 'Add person'}
        subtitle="Keep-in-touch cadence, synced with the phone"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editing ? 'Save' : 'Add person'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field.Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mom" autoFocus />
          <div className="grid grid-cols-2 gap-3">
            <Field.Input label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91…" inputMode="tel" />
            <Field.Input label="Email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" inputMode="email" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field.Select label="Cadence" value={cadence} onChange={(e) => setCadence(e.target.value)} options={CADENCE_OPTIONS} />
            {cadence === 'custom' && (
              <Field.Input label="Every (days)" value={intervalDays} onChange={(e) => setIntervalDays(e.target.value.replace(/[^0-9]/g, ''))} placeholder="21" inputMode="numeric" />
            )}
          </div>
          <Field.Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What to ask about, birthday, context…" />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Remove person"
        message="This person and their cadence will be removed."
        loading={remove.isPending}
      />
    </div>
  )
}
