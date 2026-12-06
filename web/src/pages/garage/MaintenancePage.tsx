import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AlertTriangle, Car, Check, Pencil, Plus, Trash2, Wrench } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useDeleteMaintenance,
  useMaintenanceLogs,
  useUpsertMaintenance,
  useVehicles,
} from '../../hooks/data/useGarage'
import { EmptyState, LoadingSpinner, PageHeader, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { useServiceIssues, useUpsertServiceIssue, useDeleteServiceIssue } from '../../hooks/data/useServiceIssues'
import { cn } from '../../lib/utils'
import type { ServiceIssue } from '../../types'
import { Field } from '../../components/ui/Field'
import {
  formatDate,
  paiseToRupees,
  parseRupees,
  rupeesToPaise,
} from '../../lib/format'
import { fromInputDate, toInputDate } from '../../lib/istDate'
import { toast } from '../../components/ui/Toast'
import type { MaintenanceLog, Vehicle } from '../../types'

export function MaintenancePage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: maintenance, isLoading } = useMaintenanceLogs(userId)
  const { data: vehicles } = useVehicles(userId)
  const deleteMaintenance = useDeleteMaintenance(userId)

  const [vehicle, setVehicle] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)

  const filtered = useMemo(
    () => (maintenance ?? []).filter((m) => !vehicle || m.vehicle === vehicle),
    [maintenance, vehicle]
  )

  const doDelete = async () => {
    if (!deleting) return
    try {
      await deleteMaintenance.mutateAsync(deleting)
      toast.success('Maintenance log deleted')
    } catch {
      toast.error('Failed to delete maintenance log')
    }
    setDeleting(null)
  }

  const vehicleOptions = [
    { value: '', label: 'All vehicles' },
    ...(vehicles ?? []).map((v) => ({ value: v.name, label: v.name })),
  ]

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        title="Maintenance"
        subtitle={`${filtered.length} logs recorded`}
        action={
          <Link to="/garage/maintenance/new">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" /> Add maintenance
            </Button>
          </Link>
        }
      />

      {(vehicles ?? []).length > 1 && (
        <div className="max-w-xs">
          <Field.Select
            label="Vehicle"
            value={vehicle}
            onChange={(e) => setVehicle(e.target.value)}
            options={vehicleOptions}
          />
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No maintenance logs"
          subtitle="Record services, repairs and part replacements"
          action={
            <Link to="/garage/maintenance/new">
              <Button variant="secondary" size="sm" className="gap-1.5">
                <Plus className="h-4 w-4" /> Add maintenance
              </Button>
            </Link>
          }
        />
      ) : (
        <Card>
          <div className="px-5">
            <div className="hidden grid-cols-[1.5fr_0.8fr_1fr_auto] gap-3 border-b border-white/10 py-3 text-[11px] uppercase tracking-wide text-white/35 md:grid">
              <span>Vehicle</span>
              <span>Odometer</span>
              <span>Amount</span>
              <span />
            </div>
            {filtered.map((m) => (
              <div
                key={m.id}
                className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-white/5 py-3 last:border-0 md:grid-cols-[1.5fr_0.8fr_1fr_auto]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white/80">{m.vehicle}</p>
                  <p className="text-xs text-white/35">
                    {m.service_type} · {formatDate(m.date)}
                    {m.odometer ? ` · ${m.odometer} km` : ''}
                  </p>
                </div>
                <p className="hidden text-sm text-white/70 tnum md:block">
                  {m.odometer ? `${m.odometer} km` : '—'}
                </p>
                <div className="flex items-center justify-end gap-2">
                  <span className="text-sm font-semibold text-white tnum">{paiseToRupees(m.amount)}</span>
                  <div className="flex gap-1">
                    <Link to={`/garage/maintenance/${m.id}/edit`} className="rounded-lg p-1.5 text-white/30 hover:bg-white/10 hover:text-white">
                      <Pencil className="h-3.5 w-3.5" />
                    </Link>
                    <button onClick={() => setDeleting(m.id)} className="rounded-lg p-1.5 text-white/30 hover:bg-white/10 hover:text-[#FF4D66]">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ServiceIssuesSection userId={userId} />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete maintenance log"
        message="This maintenance log will be removed."
        loading={deleteMaintenance.isPending}
      />
    </div>
  )
}

export function MaintenanceFormPage() {
  const { id } = useParams()
  return <MaintenanceForm id={id} />
}

function MaintenanceForm({ id }: { id?: string }) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const navigate = useNavigate()
  const { data: maintenance, isLoading: maintenanceLoading } = useMaintenanceLogs(userId)
  const { data: vehicles, isLoading: vehiclesLoading } = useVehicles(userId)
  const upsertMaintenance = useUpsertMaintenance(userId)

  const existing = id ? (maintenance ?? []).find((m) => m.id === id) : undefined

  if (maintenanceLoading || vehiclesLoading) return <LoadingSpinner />

  if ((vehicles ?? []).length === 0) {
    return (
      <div className="fade-up space-y-5">
        <PageHeader title={existing ? 'Edit maintenance' : 'Add maintenance'} />
        <EmptyState
          icon={Car}
          title="No vehicles yet"
          subtitle="Add a vehicle in the garage dashboard first"
          action={
            <Link to="/garage">
              <Button variant="secondary" size="sm">Go to garage</Button>
            </Link>
          }
        />
      </div>
    )
  }

  if (id && !existing) {
    return (
      <div className="fade-up space-y-5">
        <PageHeader title="Maintenance" />
        <EmptyState
          icon={Wrench}
          title="Maintenance log not found"
          action={
            <Link to="/garage/maintenance">
              <Button variant="secondary" size="sm">Back to maintenance</Button>
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="fade-up mx-auto max-w-lg space-y-5">
      <PageHeader
        title={existing ? 'Edit maintenance' : 'Add maintenance'}
        subtitle={existing ? 'Update this maintenance log' : 'Record a service or repair'}
      />
      <MaintenanceFields
        key={existing?.id ?? 'new'}
        existing={existing}
        vehicles={vehicles ?? []}
        upsert={upsertMaintenance}
        navigate={navigate}
      />
    </div>
  )
}

function MaintenanceFields({
  existing,
  vehicles,
  upsert,
  navigate,
}: {
  existing?: MaintenanceLog
  vehicles: Vehicle[]
  upsert: ReturnType<typeof useUpsertMaintenance>
  navigate: ReturnType<typeof useNavigate>
}) {
  const [vehicle, setVehicle] = useState(existing?.vehicle ?? vehicles[0]?.name ?? '')
  const [date, setDate] = useState(existing ? toInputDate(existing.date) : toInputDate(new Date().toISOString()))
  const [serviceType, setServiceType] = useState(existing?.service_type ?? '')
  const [amount, setAmount] = useState(existing ? String(existing.amount / 100) : '')
  const [odometer, setOdometer] = useState(existing?.odometer ? String(existing.odometer) : '')
  const [notes, setNotes] = useState(existing?.notes ?? '')

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!vehicle) {
      toast.error('Select a vehicle')
      return
    }
    if (!serviceType.trim()) {
      toast.error('Enter a service type')
      return
    }
    const paise = rupeesToPaise(parseRupees(amount))
    if (paise <= 0) {
      toast.error('Enter a valid amount')
      return
    }
    const odoNum = odometer.trim() ? parseFloat(odometer) : null
    if (odoNum !== null && (Number.isNaN(odoNum) || odoNum < 0)) {
      toast.error('Enter a valid odometer reading')
      return
    }
    try {
      const row: Partial<MaintenanceLog> = {
        vehicle,
        date: fromInputDate(date),
        amount: paise,
        service_type: serviceType.trim(),
        odometer: odoNum,
        notes: notes.trim() || null,
      }
      if (existing) {
        await upsert.mutateAsync({ id: existing.id, row })
        toast.success('Maintenance log updated')
      } else {
        await upsert.mutateAsync({ row })
        toast.success('Maintenance log added')
      }
      navigate('/garage/maintenance')
    } catch {
      toast.error('Failed to save maintenance log')
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Field.Select
          label="Vehicle"
          value={vehicle}
          onChange={(e) => setVehicle(e.target.value)}
          options={vehicles.map((v) => ({ value: v.name, label: v.name }))}
        />
        <Field.Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <Field.Input
        label="Service type"
        placeholder="e.g. Oil change, Tyre replacement"
        value={serviceType}
        onChange={(e) => setServiceType(e.target.value)}
        required
      />
      <div className="grid grid-cols-2 gap-4">
        <Field.Input
          label="Amount (₹)"
          type="number"
          step="0.01"
          min="0"
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        <Field.Input
          label="Odometer (km, optional)"
          type="number"
          step="1"
          min="0"
          placeholder="0"
          value={odometer}
          onChange={(e) => setOdometer(e.target.value)}
        />
      </div>
      <Field.Input
        label="Notes (optional)"
        placeholder="e.g. Replaced brake pads"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex gap-3">
        <Button type="submit" className="flex-1" loading={upsert.isPending}>
          {existing ? 'Save changes' : 'Add maintenance'}
        </Button>
        <Link to="/garage/maintenance" className="flex-1">
          <Button type="button" variant="secondary" className="w-full">Cancel</Button>
        </Link>
      </div>
    </form>
  )
}

/**
 * ServiceIssuesSection — issues spotted on a vehicle that must be reported
 * at the next service. Not a financial event (no transactions row), mirrors
 * the mobile vehicle_service_issues list exactly.
 */
const SEVERITY_CLS: Record<string, string> = {
  high: 'bg-[#EB0028]/15 text-[#FF4D66]',
  medium: 'bg-[#FFB547]/15 text-[#FFB547]',
  low: 'bg-raised text-[#8E8E96]',
}

function ServiceIssuesSection({ userId }: { userId: string }) {
  const { data: issues, isLoading } = useServiceIssues(userId)
  const { data: vehicles } = useVehicles(userId)
  const upsert = useUpsertServiceIssue(userId)
  const remove = useDeleteServiceIssue(userId)

  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [vehicle, setVehicle] = useState('')
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [severity, setSeverity] = useState('medium')
  const [odometer, setOdometer] = useState('')

  const open = (issues ?? []).filter((i) => i.status === 'open')
  const fixed = (issues ?? []).filter((i) => i.status === 'fixed')

  const save = async () => {
    if (!title.trim()) {
      toast.error('Issue title required')
      return
    }
    if (!vehicle && !(vehicles ?? []).length) {
      toast.error('Add a vehicle first')
      return
    }
    setSaving(true)
    try {
      await upsert.mutateAsync({
        row: {
          vehicle: vehicle || (vehicles ?? [])[0]?.name || '',
          title: title.trim(),
          notes: notes.trim(),
          severity,
          status: 'open',
          odometer_km: odometer.trim() ? parseInt(odometer, 10) || null : null,
        },
      })
      toast.success('Issue noted for next service')
      setFormOpen(false)
      setTitle('')
      setNotes('')
      setSeverity('medium')
      setOdometer('')
    } catch {
      toast.error('Failed to save issue')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (issue: ServiceIssue) => {
    try {
      await upsert.mutateAsync({
        id: issue.id,
        row: {
          status: issue.status === 'open' ? 'fixed' : 'open',
          fixed_at: issue.status === 'open' ? new Date().toISOString() : null,
        },
      })
    } catch {
      toast.error('Failed to update issue')
    }
  }

  const renderIssue = (issue: ServiceIssue) => (
    <div key={issue.id} className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-0">
      <button
        onClick={() => void toggleStatus(issue)}
        aria-label={issue.status === 'open' ? 'Mark fixed' : 'Reopen'}
        className={cn(
          'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors',
          issue.status === 'fixed'
            ? 'border-transparent bg-[#3EE6B0] text-[#0A0A0C]'
            : 'border-checkbox text-transparent hover:border-[#3EE6B0] hover:text-[#3EE6B0]/60',
        )}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm font-medium text-white/90', issue.status === 'fixed' && 'line-through opacity-60')}>
          {issue.title}
        </p>
        <p className="truncate text-xs text-white/40">
          {issue.vehicle}
          {issue.odometer_km ? ` · ${issue.odometer_km} km` : ''}
          {issue.notes ? ` · ${issue.notes}` : ''}
          {issue.fixed_at ? ` · fixed ${formatDate(issue.fixed_at)}` : ''}
        </p>
      </div>
      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize', SEVERITY_CLS[issue.severity] ?? SEVERITY_CLS.medium)}>
        {issue.severity}
      </span>
      <button
        onClick={() => void remove.mutateAsync(issue.id).catch(() => toast.error('Failed to delete'))}
        className="shrink-0 rounded-lg p-1.5 text-white/30 transition-colors hover:bg-white/10 hover:text-[#FF4D66]"
        aria-label="Delete issue"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  )

  return (
    <Card>
      <div className="flex items-center justify-between px-5 pt-5">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <AlertTriangle className="h-4 w-4 text-[#FFB547]" /> Report at next service
          </h3>
          <p className="mt-0.5 text-xs text-white/50">
            {open.length} open issue{open.length === 1 ? '' : 's'} to mention at the garage
          </p>
        </div>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setFormOpen(true)}>
          <Plus className="h-4 w-4" /> Note issue
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="m-5 h-20" />
      ) : (
        <div className="px-5 py-3">
          {open.length === 0 && fixed.length === 0 && (
            <p className="py-4 text-center text-sm text-white/30">
              Nothing to report — note anything odd you spot on the vehicle.
            </p>
          )}
          {open.map(renderIssue)}
          {fixed.length > 0 && (
            <>
              <p className="app-label-sm mt-4">Fixed ({fixed.length})</p>
              {fixed.map(renderIssue)}
            </>
          )}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Note a service issue"
        subtitle="Shown at the next service — not a spend"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>Note issue</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field.Select
              label="Vehicle"
              value={vehicle || (vehicles ?? [])[0]?.name || ''}
              onChange={(e) => setVehicle(e.target.value)}
              options={(vehicles ?? []).map((v) => ({ value: v.name, label: v.name }))}
            />
            <Field.Select
              label="Severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
              ]}
            />
          </div>
          <Field.Input label="Issue" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Front brake squeaks when stopping" autoFocus />
          <Field.Input label="Odometer (km, optional)" value={odometer} onChange={(e) => setOdometer(e.target.value)} inputMode="numeric" placeholder="e.g. 45210" />
          <Field.Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="When it happens, since when…" />
        </div>
      </Modal>
    </Card>
  )
}
