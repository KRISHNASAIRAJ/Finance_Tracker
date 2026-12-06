/**
 * BottomNav — mobile (< lg) floating pill navigation mirroring the phone
 * app's tab bar (raised card, 30px radius, red-soft active state) with the
 * violet Assistant mic raised in the centre, like the mobile FAB.
 * The sidebar is hidden below lg, so this is the only way around on phones.
 */
import { NavLink } from 'react-router-dom'
import { Home, Wallet, Car, CheckSquare, TrendingUp, MoreHorizontal, Mic } from 'lucide-react'
import { cn } from '../../lib/utils'

const ITEMS = [
  { to: '/', icon: Home, label: 'Home', end: true },
  { to: '/finance', icon: Wallet, label: 'Finance', end: false },
  { to: '/garage', icon: Car, label: 'Garage', end: false },
  { to: '/tasks', icon: CheckSquare, label: 'Tasks', end: false },
  { to: '/wealth', icon: TrendingUp, label: 'Wealth', end: false },
  { to: '/more', icon: MoreHorizontal, label: 'More', end: false },
]

export function BottomNav() {
  return (
    <nav
      className="fixed inset-x-3 bottom-3 z-40 rounded-[30px] border border-line-soft bg-card/95 shadow-[0_12px_40px_rgba(0,0,0,0.55)] backdrop-blur-md lg:hidden"
      aria-label="Primary"
    >
      <div className="relative grid grid-cols-7 items-center px-2 py-2">
        {ITEMS.slice(0, 3).map((item) => (
          <NavItem key={item.to} item={item} />
        ))}
        <div className="flex justify-center">
          <NavLink
            to="/assistant"
            aria-label="Open AI assistant"
            className={({ isActive }) =>
              cn(
                'flex h-12 w-12 -translate-y-3 items-center justify-center rounded-full shadow-[0_8px_24px_rgba(155,140,255,0.35)] transition-transform active:scale-95',
                isActive ? 'bg-[#F2F2F4]' : 'bg-[#9B8CFF]'
              )
            }
          >
            <Mic className="h-5 w-5 text-[#0A0A0C]" strokeWidth={2} />
          </NavLink>
        </div>
        {ITEMS.slice(3).map((item) => (
          <NavItem key={item.to} item={item} />
        ))}
      </div>
    </nav>
  )
}

function NavItem({ item }: { item: (typeof ITEMS)[number] }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={() => 'flex flex-col items-center gap-0.5 py-1'}
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'flex h-[30px] w-11 items-center justify-center rounded-full transition-colors',
              isActive ? 'bg-[#3A0A14]' : 'bg-transparent'
            )}
          >
            <item.icon
              className={cn('h-5 w-5 transition-colors', isActive ? 'text-[#FF4D66]' : 'text-[#6E6E76]')}
              strokeWidth={1.9}
            />
          </span>
          <span
            className={cn(
              'text-[10px] font-medium transition-colors',
              isActive ? 'text-[#FF4D66]' : 'text-[#6E6E76]'
            )}
          >
            {item.label}
          </span>
        </>
      )}
    </NavLink>
  )
}
