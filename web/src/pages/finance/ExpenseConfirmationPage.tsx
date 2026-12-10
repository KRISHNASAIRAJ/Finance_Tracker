import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Check, Plus } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTransactions } from '../../hooks/data/useTransactions'
import { Button } from '../../components/ui/Button'
import { EmptyState, Skeleton } from '../../components/ui/Shared'
import { AuroraBackdrop, blurItem } from '../../components/motion/shared'
import { formatDate, paiseToRupees } from '../../lib/format'
import { getCategory } from '../../lib/categoryMap'

/**
 * ExpenseConfirmationPage — parity with the mobile ExpenseConfirmation
 * screen: a clean paper receipt card (zigzag torn edges, monogram header,
 * big amount, dashed rows, barcode) under a success seal. Reads the same
 * transactions table the phone syncs.
 */

const PAPER = '#FBFAF6'

/** Scalloped seal outline (24-point starburst) for the success badge. */
function sealPoints(cx = 30, cy = 30, outer = 29, inner = 25, points = 24) {
  const pts: string[] = []
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = (Math.PI * i) / points - Math.PI / 2
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`)
  }
  return pts.join(' ')
}

/** Zigzag torn-paper edge strip (width 300, height 10). */
function zigzagPoints(flip = false) {
  const pts: string[] = []
  for (let x = 0; x <= 300; x += 10) {
    const peak = x % 20 === 0
    pts.push(`${x},${flip ? (peak ? 10 : 0) : peak ? 0 : 10}`)
  }
  return pts.join(' ')
}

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
  const amount = paiseToRupees(txn.amount)

  const methodLabel = (() => {
    const raw = txn.payment_mode ?? ''
    if (!raw) return 'Cash'
    const parts = raw.split(':')
    return parts.length > 1 && parts[1] ? `${parts[0].toUpperCase()} · ${parts[1]}` : parts[0].toUpperCase()
  })()

  const txnShort = txn.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()

  const bars = Array.from({ length: 44 }, (_, i) => {
    const code = txn.id.charCodeAt(i % txn.id.length) || 7
    return 1 + (code % 4)
  })

  const detailRows: Array<[string, string]> = [
    ['Description', txn.notes || txn.category],
    ['Category', txn.category],
    ['Type', txn.type.replace('_', ' ')],
  ]

  return (
    <div className="relative mx-auto max-w-sm space-y-6 pt-8">
      <AuroraBackdrop />

      {/* Success seal */}
      <motion.div
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 13, mass: 0.9, delay: 0.15 }}
        className="relative mx-auto h-[60px] w-[60px]"
      >
        <svg viewBox="0 0 60 60" className="h-full w-full">
          <polygon points={sealPoints()} fill="#1DB87A" />
        </svg>
        <Check
          className="absolute inset-0 m-auto h-7 w-7 text-white"
          strokeWidth={3.5}
        />
      </motion.div>

      <motion.p
        variants={blurItem}
        initial="hidden"
        animate="show"
        transition={{ delay: 0.3 }}
        className="text-center text-2xl font-semibold tracking-tight text-[#F2F2F4]"
      >
        {isIncome ? 'Income logged' : 'Expense logged'}
      </motion.p>

      {/* Receipt card */}
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 170, damping: 19, mass: 0.95, delay: 0.5 }}
      >
        <svg viewBox="0 0 300 10" preserveAspectRatio="none" className="block h-[10px] w-full">
          <polygon points={zigzagPoints(true)} fill={PAPER} />
        </svg>

        <div className="bg-[#FBFAF6] px-6 py-5 text-[#1B1B1F] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          {/* Header — monogram + brand */}
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1B1B1F] text-[15px] font-bold text-[#FBFAF6]">
              M
            </span>
            <span>
              <span className="block text-sm font-bold tracking-[0.18em]">MERIDIAN</span>
              <span className="block text-[11px] text-[#8A8578]">Personal finance tracker</span>
            </span>
          </div>

          {/* Method + txn id */}
          <div className="mt-4 flex items-center justify-between text-[11px] tracking-wide text-[#8A8578]">
            <span>{methodLabel}</span>
            <span>TXN #{txnShort}</span>
          </div>

          <div className="my-4 border-t border-dashed border-[#DCD6C8]" />

          {/* Amount */}
          <p className="text-[34px] font-bold leading-none tracking-tight">
            {isIncome ? '+' : '−'}₹{amount}
          </p>
          <p className="mt-2 text-xs text-[#8A8578]">{formatDate(txn.date)}</p>

          <div className="my-4 border-t border-dashed border-[#DCD6C8]" />

          {/* Detail rows */}
          <div className="space-y-3">
            {detailRows.map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-4">
                <span className="text-[13px] text-[#8A8578]">{label}</span>
                <span className="flex items-center gap-2 text-right text-[13px] font-medium">
                  {label === 'Category' && (
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                  )}
                  {value}
                </span>
              </div>
            ))}
          </div>

          <div className="my-4 border-t border-dashed border-[#DCD6C8]" />

          {/* Total */}
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold">Total</span>
            <span className="text-base font-bold">₹{amount}</span>
          </div>

          {/* Barcode */}
          <div className="mt-5 flex h-9 items-stretch justify-center gap-[2px]" aria-hidden>
            {bars.map((w, i) => (
              <span key={i} className="bg-[#1B1B1F]" style={{ width: w }} />
            ))}
          </div>

          <p className="mt-3 text-center text-[11px] tracking-wide text-[#8A8578]">
            Thank you · see you soon
          </p>
        </div>

        <svg viewBox="0 0 300 10" preserveAspectRatio="none" className="block h-[10px] w-full">
          <polygon points={zigzagPoints(false)} fill={PAPER} />
        </svg>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, delay: 0.95, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-2.5"
      >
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
      </motion.div>
    </div>
  )
}
