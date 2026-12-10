import { useMemo, useState } from 'react'
import { Bell, Pencil, Pill, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useMedications, useUpsertMedication, useDeleteMedication } from '../../hooks/data/usePeopleHealth'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import type { Medication } from '../../types'

function nowHHMM(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  const suffix = h >= 12 ? 'PM' : 'AM'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m ?? 0).padStart(2, '0')} ${suffix}`
}

function parseTimesText(text: string): string[] {
  return text
    .split(',')
    .map((t) => t.trim())
    .filter((t) => /^\d{1,2}:\d{2}$/.test(t))
    .map((t) => {
      const [h, m] = t.split(':')
      return `${h.padStart(2, '0')}:${m}`
    })
    .sort()
}

export function MedicationsPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: meds, isLoading } = useMedications(userId)
  const upsert = useUpsertMedication(userId)
  const remove = useDeleteMedication(userId)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Medication | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [dosage, setDosage] = useState('')
  const [timesText, setTimesText] = useState('')
  const [notes, setNotes] = useState('')
  const [active, setActive] = useState(true)

  const todayDoses = useMemo(() => {
    const list: Array<{ time: string; name: string; dosage?: string | null; taken: boolean }> = []
    for (const m of meds ?? []) {
      if (!m.active) continue
      for (const t of m.times ?? []) {
        list.push({ time: t, name: m.name, dosage: m.dosage, taken: t < nowHHMM() })
      }
    }
    return list.sort((a, b) => a.time.localeCompare(b.time))
  }, [meds])

  const resetForm = () => {
    setEditing(null)
    setName('')
    setDosage('')
    setTimesText('')
    setNotes('')
    setActive(true)
  }

  const openCreate = () => {
    resetForm()
    setFormOpen(true)
  }

  const openEdit = (med: Medication) => {
    setEditing(med)
    setName(med.name)
    setDosage(med.dosage ?? '')
    setTimesText((med.times ?? []).join(', '))
    setNotes(med.notes ?? '')
    setActive(med.active)
    setFormOpen(true)
  }

  const save = async () => {
    if (!name.trim()) {
      toast.error('Medication name required')
      return
    }
    const times = parseTimesText(timesText)
    if (times.length === 0) {
      toast.error('Add at least one dose time like 08:00, 20:00')
      return
    }
    setSaving(true)
    try {
      await upsert.mutateAsync({
        id: editing?.id,
        row: {
          name: name.trim(),
          dosage: dosage.trim() || null,
          times,
          notes: notes.trim() || null,
          active,
        },
      })
      toast.success(editing ? 'Medication updated' : 'Medication added — reminders set on your phone')
      setFormOpen(false)
    } catch {
      toast.error('Failed to save medication')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (med: Medication) => {
    try {
      await upsert.mutateAsync({ id: med.id, row: { active: !med.active } })
    } catch {
      toast.error('Failed to update')
    }
  }

  const doDelete = async () => {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting)
      toast.success('Medication deleted')
    } catch {
      toast.error('Failed to delete')
    }
    setDeleting(null)
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Health"
        title="Medications"
        subtitle="Daily pill schedule — dose reminders fire on your phone"
        action={
          <Button size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add medication
          </Button>
        }
      />

      <div className="flex items-start gap-2.5 rounded-2xl bg-[#9B8CFF]/10 px-3.5 py-3">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#9B8CFF]" />
        <p className="text-[13px] leading-relaxed text-[#9B8CFF]">
          Reminders are scheduled on the phone (they must survive the browser closing). Everything
          here edits the same list the phone uses — changes sync instantly.
        </p>
      </div>

      {todayDoses.length > 0 && (
        <Card className="p-5">
          <p className="app-label">Today's doses</p>
          <div className="mt-3 space-y-2">
            {todayDoses.map((dose, i) => (
              <div key={`${dose.name}-${dose.time}-${i}`} className="flex items-center gap-3 text-sm">
                <span className={cn('w-20 shrink-0 font-semibold tnum', dose.taken ? 'text-[#6E6E76] line-through' : 'text-[#F2F2F4]')}>
                  {fmtTime(dose.time)}
                </span>
                <span className={cn('flex-1 truncate', dose.taken ? 'text-[#6E6E76]' : 'text-[#F2F2F4]')}>
                  {dose.name}
                  {dose.dosage ? <span className="text-[#8E8E96]"> · {dose.dosage}</span> : null}
                </span>
                {dose.taken ? (
                  <span className="rounded-full bg-[#0E2A22] px-2 py-0.5 text-[11px] font-medium text-[#3EE6B0]">earlier</span>
                ) : (
                  <span className="rounded-full bg-[#FFB547]/15 px-2 py-0.5 text-[11px] font-medium text-[#FFB547]">upcoming</span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : (meds ?? []).length === 0 ? (
        <EmptyState
          icon={Pill}
          title="No medications yet"
          subtitle="Add a medicine and its daily dose times — the phone will remind you, every day."
          action={
            <Button size="sm" className="gap-1.5" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add medication
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(meds ?? []).map((med) => (
            <Card key={med.id} className={cn('group p-4', !med.active && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-tile bg-[#FF4D66]/12 text-[#FF4D66]">
                  <Pill className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#F2F2F4]">
                    {med.name}
                    {med.dosage ? <span className="font-normal text-[#8E8E96]"> · {med.dosage}</span> : null}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(med.times ?? []).map((t) => (
                      <span key={t} className="rounded-full bg-raised px-2 py-0.5 text-[11px] font-medium text-[#F2F2F4] tnum">
                        {fmtTime(t)}
                      </span>
                    ))}
                  </div>
                  {med.notes && <p className="mt-2 text-xs text-[#8E8E96]">{med.notes}</p>}
                </div>
                <span className="flex shrink-0 gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
                  <button onClick={() => openEdit(med)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#F2F2F4]" aria-label="Edit medication">
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => setDeleting(med.id)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#FF4D66]" aria-label="Delete medication">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line-soft pt-3">
                <button
                  onClick={() => void toggleActive(med)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                    med.active ? 'bg-[#3EE6B0]/12 text-[#3EE6B0]' : 'bg-raised text-[#8E8E96]',
                  )}
                >
                  <span className={cn('h-1.5 w-1.5 rounded-full', med.active ? 'bg-[#3EE6B0]' : 'bg-[#55555C]')} />
                  {med.active ? 'Reminders on' : 'Paused'}
                </button>
                <button onClick={() => openEdit(med)} className="text-xs font-medium text-[#8E8E96] hover:text-[#F2F2F4]">
                  Edit schedule
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit medication' : 'Add medication'}
        subtitle="Dose reminders are scheduled on your phone"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editing ? 'Save' : 'Add medication'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field.Input label="Medicine name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pregabalin" autoFocus />
          <div className="grid grid-cols-2 gap-3">
            <Field.Input label="Dosage" value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="e.g. 75 mg" />
            <Field.Input label="Dose times (24h)" value={timesText} onChange={(e) => setTimesText(e.target.value)} placeholder="08:00, 20:00" hint="Comma-separated, 24-hour clock." />
          </div>
          <Field.Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="With food, before bed…" />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete medication"
        message="This medication and its phone reminders will be removed."
        loading={remove.isPending}
      />
    </div>
  )
}
