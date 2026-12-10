import { Link, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * FinanceQuickActions — persistent pill bar for the Finance section.
 * Always visible (sticky under the topbar) on every /finance* screen, so
 * hopping between Add expense / Accounts / Cards / Lent never needs the
 * back arrow. The current section's pill is white and slides between tabs
 * like a Ledgerly folder tab (spring layout animation); Add expense is
 * always the white primary. Renders nothing outside Finance routes.
 */
const LINKS = [
  { label: 'Add expense', to: '/finance/transactions/new', match: '/finance/transactions/new', primary: true },
  { label: 'Accounts', to: '/finance/accounts', match: '/finance/accounts' },
  { label: 'Cards', to: '/finance/cards', match: '/finance/cards' },
  { label: 'Lent / Borrowed', to: '/finance/lent', match: '/finance/lent' },
  { label: 'Recurring', to: '/finance/recurring', match: '/finance/recurring' },
  { label: 'Payzapp', to: '/finance/payzapp', match: '/finance/payzapp' },
  { label: 'Balance', to: '/finance/balance', match: '/finance/balance' },
] as const

export function FinanceQuickActions() {
  const { pathname } = useLocation()
  if (!pathname.startsWith('/finance')) return null

  return (
    <div className="sticky top-16 z-20 border-b border-line-soft bg-canvas/75 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-10">
      <div className="flex gap-2 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {LINKS.map((link) => {
          const active = pathname === link.match || pathname.startsWith(`${link.match}/`)
          const primary = 'primary' in link && link.primary
          const showPill = active && !primary
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors active:scale-95',
                primary
                  ? 'bg-[#EDEEF2] text-[#0A0B0E]'
                  : active
                    ? 'text-[#0A0B0E]'
                    : 'bg-raised text-[#EDEEF2] hover:bg-chip',
              )}
            >
              {showPill && (
                <motion.span
                  layoutId="finance-folder-tab"
                  className="absolute inset-0 rounded-full bg-[#EDEEF2]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  aria-hidden
                />
              )}
              {primary && <Plus className="relative h-4 w-4" strokeWidth={2.5} />}
              <span className="relative">{link.label}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
