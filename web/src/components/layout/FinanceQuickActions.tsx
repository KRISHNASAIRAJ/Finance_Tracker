import { Link, useLocation } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * FinanceQuickActions — persistent pill bar for the Finance section.
 * Always visible (sticky under the topbar) on every /finance* screen, so
 * hopping between Add expense / Accounts / Cards / Lent never needs the
 * back arrow. The current section's pill is white; Add expense is always
 * the white primary. Renders nothing outside Finance routes.
 */
const LINKS = [
  { label: 'Add expense', to: '/finance/transactions/new', match: '/finance/transactions/new', primary: true },
  { label: 'Accounts', to: '/finance/accounts', match: '/finance/accounts' },
  { label: 'Cards', to: '/finance/cards', match: '/finance/cards' },
  { label: 'Lent / Borrowed', to: '/finance/lent', match: '/finance/lent' },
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
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-all active:scale-95',
                primary || active
                  ? 'bg-[#F2F2F4] text-[#0A0A0C]'
                  : 'bg-raised text-[#F2F2F4] hover:bg-chip',
              )}
            >
              {primary && <Plus className="h-4 w-4" strokeWidth={2.5} />}
              {link.label}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
