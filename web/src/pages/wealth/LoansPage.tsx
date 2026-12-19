import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Landmark, Lock, Pencil, Plus, Trash2, Wallet, Calculator } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useCreateFD,
  useCreateLoan,
  useDeleteFD,
  useDeleteLoan,
  useFDs,
  useLoans,
  useUpdateFD,
  useUpdateLoan,
} from '../../hooks/data/useInvestments'
import { PageHeader, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Field } from '../../components/ui/Field'
import { parseRupees, paiseToRupees, rupeesToPaise } from '../../lib/format'
import { toast } from '../../components/ui/Toast'
import type { FixedDeposit, Loan } from '../../types'

type Entry = Loan | FixedDeposit

export function LoansPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: loans, isLoading } = useLoans(userId)
  const { data: fds, isLoading: fdsLoading } = useFDs(userId)
  const deleteLoan = useDeleteLoan(userId)
  const deleteFD = useDeleteFD(userId)

  const [deleting, setDeleting] = useState<Entry | null>(null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const [creating, setCreating] = useState<'loan' | 'fd' | null>(null)
  const [adjusting, setAdjusting] = useState<Loan | null>(null)

  const totalLoans = (loans ?? []).reduce((s, l) => s + (l.amount || 0), 0)
  const totalFDs = (fds ?? []).reduce((s, f) => s + (f.amount || 0), 0)
  const netPosition = totalFDs - totalLoans
  // Biggest exposure first, like the mobile list.
  const sortedLoans = [...(loans ?? [])].sort((a, b) => (b.amount || 0) - (a.amount || 0))
  const sortedFDs = [...(fds ?? [])].sort((a, b) => (b.amount || 0) - (a.amount || 0))

  const doDelete = async () => {
    if (!deleting) return
    try {
      const isFD = (fds ?? []).some((f) => f.id === deleting.id)
      if (isFD) {
        await deleteFD.mutateAsync(deleting.id)
        toast.success('FD deleted')
      } else {
        await deleteLoan.mutateAsync(deleting.id)
        toast.success('Loan deleted')
      }
    } catch {
      toast.error('Failed to delete')
    }
    setDeleting(null)
  }

  const renderEntry = (entry: Entry, kind: 'loan' | 'fd') => {
    const isFD = kind === 'fd'
    const Icon = isFD ? Lock : Wallet
    const accent = isFD ? '#3EE6B0' : '#FF4D66'
    return (
      <Card key={entry.id} className="group p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${accent}1A` }}
            >
              <Icon className="h-4 w-4" style={{ color: accent }} />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white/85">{entry.name}</p>
              <p className="text-xs text-white/35">{isFD ? 'Deposit value' : 'Outstanding principal'}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <p className="text-sm font-semibold tnum" style={{ color: accent }}>
              {isFD ? '+' : '−'}
              {paiseToRupees(entry.amount)}
            </p>
            <div className="flex gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
              {!isFD && (
                <button
                  onClick={() => setAdjusting(entry as Loan)}
                  className="rounded-lg p-1.5 text-white/30 hover:bg-white/10 hover:text-violet"
                  title="Adjust outstanding"
                >
                  <Calculator className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={() => setEditing(entry)}
                className="rounded-lg p-1.5 text-white/30 hover:bg-white/10 hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setDeleting(entry)}
                className="rounded-lg p-1.5 text-white/30 hover:bg-white/10 hover:text-red-soft"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        title="Loans & FDs"
        subtitle={
          (loans ?? []).length + (fds ?? []).length > 0
            ? `${loans?.length ?? 0} loan${(loans?.length ?? 0) > 1 ? 's' : ''} · ${paiseToRupees(totalLoans)} outstanding · ${fds?.length ?? 0} FD${(fds?.length ?? 0) > 1 ? 's' : ''} · ${paiseToRupees(totalFDs)}`
            : 'Track outstanding loans and fixed deposits against your wealth'
        }
        action={
          <div className="flex gap-2">
            <Button size="sm" className="gap-1.5" onClick={() => setCreating('loan')}>
              <Plus className="h-4 w-4" /> Add loan
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setCreating('fd')}>
              <Landmark className="h-4 w-4" /> Add FD
            </Button>
          </div>
        }
      />

      {/* Net position */}
      <div className="rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-white/40">Net position</p>
        <p className={`mt-1 text-3xl font-extrabold tracking-tight tnum ${netPosition >= 0 ? 'text-mint' : 'text-red-soft'}`}>
          {netPosition >= 0 ? '+' : '−'}{paiseToRupees(Math.abs(netPosition))}
        </p>
        <div className="mt-3 flex items-center gap-4">
          <div>
            <p className="text-sm font-semibold text-white">{paiseToRupees(totalLoans)}</p>
            <p className="text-[10px] uppercase tracking-widest text-white/40">Owed</p>
          </div>
          <div className="h-6 w-px bg-white/10" />
          <div>
            <p className="text-sm font-semibold text-white">{paiseToRupees(totalFDs)}</p>
            <p className="text-[10px] uppercase tracking-widest text-white/40">Deposits</p>
          </div>
        </div>
      </div>

      {/* Loans section */}
      <div className="flex items-center gap-2 pt-1">
        <Wallet className="h-4 w-4 text-red-soft" />
        <h2 className="text-xs font-semibold uppercase tracking-widest text-white/40">Loans</h2>
      </div>
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : (loans ?? []).length === 0 ? (
        <p className="rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-6 text-center text-sm text-white/35">
          No loans tracked.
        </p>
      ) : (
        <div className="space-y-3">{sortedLoans.map((l) => renderEntry(l, 'loan'))}</div>
      )}

      {/* FDs section */}
      <div className="flex items-center gap-2 pt-3">
        <Lock className="h-4 w-4 text-mint" />
        <h2 className="text-xs font-semibold uppercase tracking-widest text-white/40">Fixed Deposits</h2>
      </div>
      {fdsLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : (fds ?? []).length === 0 ? (
        <p className="rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-6 text-center text-sm text-white/35">
          No FDs tracked. FD amounts add to your net wealth.
        </p>
      ) : (
        <div className="space-y-3">{sortedFDs.map((f) => renderEntry(f, 'fd'))}</div>
      )}

      <EntryModal
        open={!!creating || !!editing}
        kind={
          editing ? ((fds ?? []).some((f) => f.id === editing.id) ? 'fd' : 'loan') : (creating as 'loan' | 'fd')
        }
        entry={editing}
        onClose={() => {
          setCreating(null)
          setEditing(null)
        }}
      />

      <AdjustLoanModal loan={adjusting} onClose={() => setAdjusting(null)} />

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete entry"
        message="This entry will be permanently removed."
        loading={deleteLoan.isPending || deleteFD.isPending}
      />
    </div>
  )
}

function AdjustLoanModal({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const { user } = useAuth()
  const updateLoan = useUpdateLoan(user?.id ?? '')
  const [sign, setSign] = useState<'minus' | 'plus'>('minus')
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (loan) {
      setSign('minus')
      setAmount('')
    }
  }, [loan])

  const apply = async () => {
    if (!loan) return
    const rupees = parseRupees(amount)
    if (!rupees || rupees <= 0) {
      toast.error('Enter a valid amount')
      return
    }
    const delta = rupeesToPaise(rupees) * (sign === 'minus' ? -1 : 1)
    const next = Math.max(0, loan.amount + delta)
    setSaving(true)
    try {
      await updateLoan.mutateAsync({ id: loan.id, row: { amount: next } })
      toast.success(sign === 'minus' ? 'Outstanding reduced' : 'Outstanding increased')
      onClose()
    } catch {
      toast.error('Failed to update')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={!!loan} onClose={onClose} title="Adjust outstanding">
      <div className="space-y-4">
        {loan && (
          <p className="text-sm text-white/50">
            {loan.name} · current {paiseToRupees(loan.amount)}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSign('minus')}
            className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
              sign === 'minus'
                ? 'border-red-soft bg-red-soft/10 text-white'
                : 'border-white/10 text-white/50 hover:bg-white/5'
            }`}
          >
            − Reduce
          </button>
          <button
            type="button"
            onClick={() => setSign('plus')}
            className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
              sign === 'plus'
                ? 'border-mint bg-mint/10 text-white'
                : 'border-white/10 text-white/50 hover:bg-white/5'
            }`}
          >
            + Add
          </button>
        </div>
        <Field.Input
          label="Amount (₹)"
          type="number"
          step="0.01"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          required
        />
        <div className="flex gap-3">
          <Button className="flex-1" onClick={apply} loading={saving}>
            {sign === 'minus' ? '− Reduce outstanding' : '+ Add to outstanding'}
          </Button>
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function EntryModal({
  open,
  kind,
  entry,
  onClose,
}: {
  open: boolean
  kind: 'loan' | 'fd'
  entry: Entry | null
  onClose: () => void
}) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const createLoan = useCreateLoan(userId)
  const updateLoan = useUpdateLoan(userId)
  const createFD = useCreateFD(userId)
  const updateFD = useUpdateFD(userId)

  const isFD = kind === 'fd'
  const isEditing = !!entry

  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(entry?.name ?? '')
    setAmount(entry ? String(entry.amount / 100) : '')
  }, [open, entry])

  const onSubmit = async () => {
    if (!name.trim()) {
      toast.error(isFD ? 'FD name required' : 'Loan name required')
      return
    }
    const amt = rupeesToPaise(parseRupees(amount))
    if (amt <= 0) {
      toast.error(isFD ? 'Enter a valid deposit amount' : 'Enter a valid outstanding amount')
      return
    }
    setSaving(true)
    try {
      if (isFD) {
        const row: Partial<FixedDeposit> = { name: name.trim(), amount: amt }
        if (entry) {
          await updateFD.mutateAsync({ id: entry.id, row })
          toast.success('FD updated')
        } else {
          await createFD.mutateAsync({ row })
          toast.success('FD added')
        }
      } else {
        const row: Partial<Loan> = { name: name.trim(), amount: amt }
        if (entry) {
          await updateLoan.mutateAsync({ id: entry.id, row })
          toast.success('Loan updated')
        } else {
          await createLoan.mutateAsync({ row })
          toast.success('Loan added')
        }
      }
      onClose()
    } catch {
      toast.error('Failed to save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={isFD ? (isEditing ? 'Edit FD' : 'Add FD') : isEditing ? 'Edit loan' : 'Add loan'}>
      <div className="space-y-4">
        <Field.Input
          label={isFD ? 'FD name' : 'Loan name'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isFD ? 'e.g. HDFC FD' : 'e.g. Bike loan'}
          required
        />
        <Field.Input
          label={isFD ? 'Deposit amount (₹)' : 'Outstanding amount (₹)'}
          type="number"
          step="0.01"
          min="0"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          required
        />
        <p className="text-xs text-white/35">
          Net wealth on the{' '}
          <Link to="/wealth" className="text-violet hover:underline">
            Wealth dashboard
          </Link>{' '}
          is calculated as Investments + FDs − Loans.
        </p>
        <div className="flex gap-3">
          <Button className="flex-1" onClick={onSubmit} loading={saving}>
            {isEditing ? 'Save changes' : isFD ? 'Add FD' : 'Add loan'}
          </Button>
          <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  )
}
