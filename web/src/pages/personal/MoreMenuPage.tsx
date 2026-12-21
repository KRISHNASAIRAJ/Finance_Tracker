import { Link } from 'react-router-dom'
import {
  FileBarChart2,
  Newspaper,
  StickyNote,
  Target,
  ChefHat,
  Salad,
  Flag,
  CalendarDays,
  Ticket,
  Mic,
  Bell,
  Package,
  ShoppingCart,
  ShoppingBasket,
  Users,
  Pill,
  HeartPulse,
  TrendingDown,
  CalendarRange,
} from 'lucide-react'
import { PageHeader } from '../../components/ui/Shared'
import { ThemeToggle } from '../../components/ui/ThemeToggle'
import { cn } from '../../lib/utils'

const LINKS = [
  { to: '/assistant', icon: Mic, color: '#9B8CFF', title: 'AI Assistant', subtitle: 'Voice & text — add anything, confirm first' },
  { to: '/notifications', icon: Bell, color: '#FF4D66', title: 'Notifications', subtitle: 'Everything that needs attention today' },
  { to: '/more/report', icon: FileBarChart2, color: '#4DA3FF', title: 'Combined Report', subtitle: 'Net worth, allocation & monthly spend' },
  { to: '/more/daily-report', icon: Newspaper, color: '#FFB547', title: 'Daily Report', subtitle: 'AI evening summary & morning briefing' },
  { to: '/finance/cashflow', icon: TrendingDown, color: '#3EE6B0', title: 'Cash-flow forecast', subtitle: 'Projected balance, next 90 days' },
  { to: '/finance/weekly-review', icon: CalendarRange, color: '#9B8CFF', title: 'Weekly review', subtitle: 'This week vs last week' },
  { to: '/more/notes', icon: StickyNote, color: '#FFB547', title: 'Personal Notes', subtitle: 'Folders, pins & recently deleted' },
  { to: '/more/essentials', icon: Package, color: '#9B8CFF', title: 'Routine essentials', subtitle: 'Repeat-buys with refill reminders' },
  { to: '/more/buy-list', icon: ShoppingCart, color: '#3EE6B0', title: 'Buy list', subtitle: 'Things to buy, with dates & links' },
  { to: '/more/grocery-list', icon: ShoppingBasket, color: '#3EE6B0', title: 'Grocery list', subtitle: 'The run list with quantities' },
  { to: '/more/people', icon: Users, color: '#4DA3FF', title: 'People', subtitle: 'Keep-in-touch cadences' },
  { to: '/more/medications', icon: Pill, color: '#FF4D66', title: 'Medications', subtitle: 'Daily pill schedule & reminders' },
  { to: '/more/occipital-care', icon: HeartPulse, color: '#FF4D66', title: 'Occipital care', subtitle: 'Exercises, habits & pain log' },
  { to: '/more/offers', icon: Ticket, color: '#FFB547', title: 'Offers', subtitle: 'Coupons with expiry reminders' },
  { to: '/more/goals', icon: Target, color: '#3EE6B0', title: 'Goals 2026', subtitle: 'Track yearly goals' },
  { to: '/career/goals', icon: Flag, color: '#9B8CFF', title: 'Career Goals', subtitle: '2025 → 2031 roadmap & milestones' },
  { to: '/more/recipes', icon: ChefHat, color: '#FF4D66', title: 'Recipes', subtitle: 'Your recipe collection' },
  { to: '/more/diet', icon: Salad, color: '#3EE6B0', title: 'Diet Viewer', subtitle: 'Weekly meal plan' },
  { to: '/meals/planner', icon: CalendarDays, color: '#4DA3FF', title: 'Meal Planner', subtitle: 'Plan what to cook, 7 days ahead' },
]

export function MoreMenuPage() {
  return (
    <div className="fade-up space-y-5">
      <PageHeader eyebrow="Meridian" title="More" subtitle="Every module, in one place" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {LINKS.map(({ to, icon: Icon, color, title, subtitle }) => (
          <Link
            key={to + title}
            to={to}
            className={cn(
              'group rounded-card border border-line-soft bg-card p-5',
              'transition-colors hover:border-checkbox',
            )}
          >
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-tile"
              style={{ backgroundColor: `${color}1F`, color }}
            >
              <Icon className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <p className="mt-3 text-sm font-semibold text-text">{title}</p>
            <p className="mt-1 text-xs leading-relaxed text-text-dim">{subtitle}</p>
          </Link>
        ))}
      </div>
      <div className="rounded-card border border-line-soft bg-card p-5">
        <p className="app-label mb-4">Appearance</p>
        <ThemeToggle />
      </div>
    </div>
  )
}
