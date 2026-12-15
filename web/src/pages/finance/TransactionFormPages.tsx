/**
 * AddExpensePage / EditTransactionPage — shared transaction form.
 * Windfall-style: type it naturally → smart parser fills amount/category/notes.
 *
 * Edit mode gates on loading and 404s cleanly: field state is initialized
 * from the loaded transaction inside a keyed child component, so a cold
 * load/deep-link can never render (and save) blank defaults over an
 * existing transaction.
 */
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Sparkles, ArrowRight, Check, Receipt } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useTransactions,
  useCreateTransaction,
  useUpdateTransaction,
} from '../../hooks/data/useTransactions'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../lib/categoryMap'
import { fromInputDate, toInputDate } from '../../lib/istDate'
import { parseRupees, rupeesToPaise } from '../../lib/format'
import { smartParse } from '../../lib/smartParse'
import { learnedCategory, suggestForName } from '../../lib/categoryLearning'
import { toast } from '../../components/ui/Toast'
import type { Transaction } from '../../types'

const PAYMENT_MODES = [
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
]

export function AddExpensePage() {
  return <TransactionForm />
}

export function EditTransactionPage() {
  const { id } = useParams()
  return <TransactionForm id={id} />
}

function TransactionForm({ id }: { id?: string }) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const navigate = useNavigate()

  const { data: txns, isLoading } = useTransactions(userId)
  const createTxn = useCreateTransaction(userId)
  const updateTxn = useUpdateTransaction(userId)

  const existing = id ? (txns ?? []).find((t) => t.id === id) : undefined

  if (id && isLoading) return <Skeleton className="h-96 w-full" />

  if (id && !existing) {
    return (
      <EmptyState
        icon={Receipt}
        title="Transaction not found"
        subtitle="It may have been deleted, or the sync has not caught up yet."
        action={
          <Link to="/finance/transactions">
            <Button size="sm">View all transactions</Button>
          </Link>
        }
      />
    )
  }

  return (
    <TransactionFields
      key={existing?.id ?? 'new'}
      existing={existing}
      history={txns ?? []}
      createTxn={createTxn}
      updateTxn={updateTxn}
      navigate={navigate}
    />
  )
}

function TransactionFields({
  existing,
  history,
  createTxn,
  updateTxn,
  navigate,
}: {
  existing?: Transaction
  history: Transaction[]
  createTxn: ReturnType<typeof useCreateTransaction>
  updateTxn: ReturnType<typeof useUpdateTransaction>
  navigate: ReturnType<typeof useNavigate>
}) {
  const [type, setType] = useState<'expense' | 'income'>(existing?.type === 'income' ? 'income' : 'expense')
  const [category, setCategory] = useState(existing?.category ?? 'Food & Dining')
  const [amount, setAmount] = useState(existing ? String(existing.amount / 100) : '')
  const [date, setDate] = useState(existing ? toInputDate(existing.date) : toInputDate(new Date().toISOString()))
  const [paymentMode, setPaymentMode] = useState(existing?.payment_mode ?? 'upi')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [smartInput, setSmartInput] = useState('')
  const [smartUsed, setSmartUsed] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const categories = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES

  const applySmartParse = () => {
    const parsed = smartParse(smartInput)
    if (parsed.amount === null && !parsed.notes) {
      setError('Add an amount, e.g. "Lunch 300 upi" or "Salary 45000"')
      return
    }
    setError('')
    setType(parsed.type)
    if (parsed.amount !== null) setAmount(String(parsed.amount))
    if (parsed.notes) setNotes(parsed.notes)
    // The user's own history beats the keyword guess: last time this name was
    // tagged Grocery, so it starts as Grocery again.
    setCategory(learnedCategory(parsed.notes ?? '', history, parsed.type) ?? parsed.category)
    if (parsed.paymentMode) setPaymentMode(parsed.paymentMode)
    if (parsed.date) setDate(toInputDate(parsed.date.toISOString()))
    setSmartUsed(true)
  }

  // What the last transaction with this name looked like, offered as
  // one-tap chips (the date always stays whatever the form already has).
  const nameSuggestion = existing ? null : suggestForName(notes, history, type)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const paise = rupeesToPaise(parseRupees(amount))
    if (!paise || paise <= 0) {
      setError('Enter a valid amount')
      return
    }
    setError('')
    setSaving(true)
    const row: Partial<Transaction> = {
      type,
      amount: paise,
      currency: 'INR',
      category,
      date: fromInputDate(date),
      source: existing?.source ?? 'manual',
      payment_mode: paymentMode,
      notes: notes.trim() || null,
    }
    try {
      if (existing) {
        await updateTxn.mutateAsync({ id: existing.id, row })
        toast.success('Transaction updated')
        navigate('/finance/transactions')
      } else {
        const created = await createTxn.mutateAsync({ row })
        toast.success('Transaction added')
        // Mobile parity: land on the confirmation receipt after logging.
        navigate(created?.id ? `/finance/transactions/${created.id}/confirmation` : '/finance/transactions')
      }
    } catch {
      toast.error('Failed to save transaction')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fade-up mx-auto max-w-lg space-y-5">
      <PageHeader
        title={existing ? 'Edit transaction' : 'Add transaction'}
        subtitle={existing ? 'Update this transaction' : 'Record an expense or income'}
      />

      <form onSubmit={onSubmit} className="space-y-5">
        {/* Smart add — Windfall-style natural language entry */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3">
            <Sparkles className="h-4 w-4 shrink-0 text-white/40" />
            <input
              value={smartInput}
              onChange={(e) => setSmartInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applySmartParse() } }}
              placeholder='Type it — try "Lunch at Starbucks 300 UPI"'
              className="h-10 flex-1 bg-transparent text-sm text-white placeholder:text-white/30 focus:outline-none"
            />
            <button
              type="button"
              onClick={applySmartParse}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80 transition-colors hover:bg-white/20"
              aria-label="Parse"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-2 text-[11px] text-white/35">
            Type it naturally — amount, category and payment are filled for you to review.
          </p>
        </div>

        {/* Review chips */}
        {smartUsed && !existing && (
          <div className="flex flex-wrap gap-2">
            {amount && (
              <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80">
                <Check className="h-3 w-3 text-mint" /> ₹{amount}
              </span>
            )}
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80">
              {category}
            </span>
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs uppercase text-white/80">
              {paymentMode}
            </span>
            <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/80">
              {date}
            </span>
          </div>
        )}

        {/* Last-time suggestion for this name: price + category, one tap each */}
        {nameSuggestion && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-white/35">
              Last time{nameSuggestion.count > 1 ? ` · ${nameSuggestion.count} entries` : ''}:
            </span>
            <button
              type="button"
              onClick={() => setAmount(String(nameSuggestion.amountPaise / 100))}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-white/80 transition-colors hover:bg-white/10"
            >
              ₹{(nameSuggestion.amountPaise / 100).toLocaleString('en-IN')}
            </button>
            <button
              type="button"
              onClick={() => setCategory(nameSuggestion.category)}
              className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-white/80 transition-colors hover:bg-white/10"
            >
              {nameSuggestion.category}
            </button>
          </div>
        )}

        {/* Type toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 p-1">
          {(['expense', 'income'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => { setType(t); setCategory(t === 'expense' ? 'Food & Dining' : 'Salary') }}
              className={`rounded-lg py-2 text-sm font-medium transition-colors ${
                type === t ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white/70'
              }`}
            >
              {t === 'expense' ? 'Expense' : 'Income'}
            </button>
          ))}
        </div>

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

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-white/60">Category</label>
          <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
            {categories.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => setCategory(c.name)}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  category === c.name
                    ? 'border-white/35 bg-white/10 text-white'
                    : 'border-white/10 text-white/50 hover:border-white/25'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color }} />
                <span className="truncate">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field.Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <Field.Select
            label="Payment mode"
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value)}
            options={PAYMENT_MODES}
          />
        </div>

        <Field.Input
          label="Notes (optional)"
          placeholder="What was this for?"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error && <p className="text-sm text-red-soft">{error}</p>}

        <div className="flex gap-3">
          <Button type="submit" className="flex-1" loading={saving}>
            {existing ? 'Save changes' : 'Add transaction'}
          </Button>
          <Link to="/finance/transactions" className="flex-1">
            <Button type="button" variant="secondary" className="w-full">Cancel</Button>
          </Link>
        </div>
      </form>
    </div>
  )
}
