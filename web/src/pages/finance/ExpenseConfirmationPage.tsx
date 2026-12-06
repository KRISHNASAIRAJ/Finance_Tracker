import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Check, Plus } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTransactions } from '../../hooks/data/useTransactions'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState, Skeleton } from '../../components/ui/Shared'
import { formatDate, paiseToRupees } from '../../lib/format'
import { getCategory } from '../../lib/categoryMap'

/**
 * ExpenseConfirmationPage — parity with the mobile ExpenseConfirmation
 * screen: a calm "saved" receipt for the transaction just logged, with
 * links onward. Reads the same transactions table the phone syncs.
 */
export function ExpenseConfirmationPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: txns, isLoading } = useTransactions(userId)

  const txn = useMemo(() => (txns ?? []).find((t) => t.id === id) ?? null, [txns, id])

  if (isLoading) return <Skeleton className="h-64 w-full" />

  if (!txn) {
    return (
      <EmptyState
        icon={Check}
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

  const isIncome = txn.type === 'income'
  const meta = getCategory(txn.category)

  const rows: Array<[string, string]> = [
    ['Category', txn.category],
    ['Date', formatDate(txn.date)],
    ['Payment', txn.payment_mode ?? '—'],
    ['Type', txn.type.replace('_', ' ')],
  ]
  if (txn.notes) rows.push(['Note', txn.notes])

  return (
    <div className="mx-auto max-w-md space-y-5 pt-6">
      <motion.div
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#3EE6B0]"
      >
        <Check className="h-10 w-10 text-[#0A0A0C]" strokeWidth={3} />
      </motion.div>

      <div className="text-center">
        <p className="app-label">{isIncome ? 'Income logged' : 'Expense logged'}</p>
        <p className="mt-2 text-4xl font-medium tracking-tight text-[#F2F2F4] tnum">
          {isIncome ? '+' : '−'}
          {paiseToRupees(txn.amount)}
        </p>
        <p className="mt-1 text-sm text-[#8E8E96]">
          {txn.notes || txn.category} · synced to your phone
        </p>
      </div>

      <Card className="overflow-hidden">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5 last:border-0">
            <span className="app-label-sm">{label}</span>
            <span className="flex items-center gap-2 text-sm font-medium text-[#F2F2F4]">
              {label === 'Category' && (
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
              )}
              {value}
            </span>
          </div>
        ))}
      </Card>

      <div className="flex flex-col gap-2.5">
        <Link to="/finance/transactions/new">
          <Button className="w-full gap-2">
            <Plus className="h-4 w-4" /> Log another
          </Button>
        </Link>
        <Link to="/finance/transactions">
          <Button variant="secondary" className="w-full gap-2">
            View all transactions <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  )
}
