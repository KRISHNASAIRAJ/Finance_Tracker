import { CreditCard, Wallet } from 'lucide-react'
import { cn } from '../../lib/utils'

/**
 * BrandMark — recognizable monogram tiles for banks, wallets, and card
 * networks. Self-contained (no hotlinked brand assets): each known brand
 * gets its brand colours + short wordmark; unknown names fall back to
 * initials (banks) or a neutral icon tile (wallets/cards).
 */
import { SIZE_CLS, type BrandStyle, type Size } from './brandMarkTypes'
import { Tile } from './BrandMarkTile'

const BANK_BRANDS: Array<[string[], BrandStyle]> = [
  [['hdfc'], { label: 'HDFC', bg: '#FFFFFF', fg: '#004C8F', symbol: 'hdfc' }],
  [['state bank', 'sbi'], { label: 'SBI', bg: '#FFFFFF', fg: '#0B5BD7', symbol: 'sbi' }],
  [['icici'], { label: 'ICICI', bg: '#002E5D', fg: '#FFFFFF', symbol: 'icici' }],
  [['axis'], { label: 'AXIS', bg: '#FFFFFF', fg: '#A0194B', symbol: 'axis' }],
  [['kotak'], { label: 'KOTAK', bg: '#DA251D', fg: '#FFFFFF' }],
  [['yes bank'], { label: 'YES', bg: '#003DA5', fg: '#FFFFFF' }],
  [['indusind'], { label: 'II', bg: '#802D21', fg: '#FFFFFF' }],
  [['punjab', 'pnb'], { label: 'PNB', bg: '#8B1E3F', fg: '#FFFFFF' }],
  [['baroda', 'bob'], { label: 'B', bg: '#F26522', fg: '#FFFFFF', symbol: 'bob' }],
  [['canara'], { label: 'CANARA', bg: '#005BAA', fg: '#FFFFFF' }],
  [['union bank'], { label: 'UB', bg: '#F26522', fg: '#FFFFFF' }],
  [['idfc'], { label: 'IDFC', bg: '#00695C', fg: '#FFFFFF' }],
  [['federal'], { label: 'FED', bg: '#00529B', fg: '#FFFFFF' }],
  [['rbl'], { label: 'RBL', bg: '#002E87', fg: '#FFFFFF' }],
  [['bandhan'], { label: 'BND', bg: '#0070BC', fg: '#FFFFFF' }],
  [['au small', 'au bank'], { label: 'AU', bg: '#7B2D8B', fg: '#FFFFFF' }],
  [['hsbc'], { label: 'HSBC', bg: '#FFFFFF', fg: '#DB0011', symbol: 'hsbc' }],
  [['citi'], { label: 'citi', bg: '#2557D6', fg: '#FFFFFF' }],
  [['deutsche'], { label: 'DB', bg: '#0018A8', fg: '#FFFFFF' }],
  [['standard chartered', 'scb'], { label: 'SCB', bg: '#0072CE', fg: '#FFFFFF' }],
  [['dbs'], { label: 'DBS', bg: '#E31837', fg: '#FFFFFF' }],
  [['slice'], { label: 'slice', bg: '#B000F0', fg: '#FFFFFF' }],
  [['jupiter'], { label: 'JUP', bg: '#E95420', fg: '#FFFFFF' }],
  [['onecard'], { label: '1C', bg: '#171321', fg: '#F2F2F4' }],
]

const WALLET_BRANDS_BY_ID: Record<string, BrandStyle> = {
  amazon_pay: { label: 'a', bg: '#232F3E', fg: '#FF9900', symbol: 'amazon' },
  phonepe: { label: 'पे', bg: '#FFFFFF', fg: '#5F259F', symbol: 'phonepe' },
  zepto: { label: 'zepto', bg: '#440099', fg: '#FFFFFF' },
  blinkit: { label: 'blinkit', bg: '#F8CB46', fg: '#256E00' },
  bigbasket: { label: 'bb', bg: '#9DC41E', fg: '#1A1A1A', symbol: 'bigbasket' },
  hp_pay: { label: 'HP PAY', bg: '#1C3D6E', fg: '#FFFFFF', symbol: 'hp' },
  payzapp: { label: 'PayZ', bg: '#DA251D', fg: '#FFFFFF' },
  gpay: { label: 'G', bg: '#F2F2F4', fg: '#4285F4' },
  paytm: { label: 'paytm', bg: '#00B9F1', fg: '#002E6E' },
}

const WALLET_BRANDS_BY_NAME: Array<[string, BrandStyle]> = [
  ['amazon', WALLET_BRANDS_BY_ID.amazon_pay],
  ['phonepe', WALLET_BRANDS_BY_ID.phonepe],
  ['zepto', WALLET_BRANDS_BY_ID.zepto],
  ['blinkit', WALLET_BRANDS_BY_ID.blinkit],
  ['bigbasket', WALLET_BRANDS_BY_ID.bigbasket],
  ['hp pay', WALLET_BRANDS_BY_ID.hp_pay],
  ['payzapp', WALLET_BRANDS_BY_ID.payzapp],
  ['google pay', WALLET_BRANDS_BY_ID.gpay],
  ['gpay', WALLET_BRANDS_BY_ID.gpay],
  ['paytm', WALLET_BRANDS_BY_ID.paytm],
]

function initialsOf(name: string): string {
  const words = name.split(/[^a-zA-Z0-9]+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return (words[0] ?? '?').slice(0, 2).toUpperCase()
}

function bankStyle(name: string): BrandStyle {
  const lower = name.toLowerCase()
  for (const [keywords, style] of BANK_BRANDS) {
    if (keywords.some((k) => lower.includes(k))) return style
  }
  if (lower.trim() === 'fi') return { label: 'Fi', bg: '#00B386', fg: '#052E22' }
  return { label: initialsOf(name), bg: '#0E2038', fg: '#4DA3FF' }
}

function walletStyle(id?: string, name?: string | null): BrandStyle | null {
  if (id && WALLET_BRANDS_BY_ID[id]) return WALLET_BRANDS_BY_ID[id]
  const lower = (name ?? id ?? '').toLowerCase()
  for (const [keyword, style] of WALLET_BRANDS_BY_NAME) {
    if (lower.includes(keyword)) return style
  }
  return null
}

export function BrandMark({
  name,
  kind = 'bank',
  id,
  network,
  bank,
  size = 'md',
  className,
}: {
  /** Account / wallet / card display name (for detection + initials). */
  name?: string | null
  kind?: 'bank' | 'wallet' | 'card'
  /** Wallet provider id (amazon_pay, phonepe, …) — takes precedence over name. */
  id?: string
  /** Card network: VISA | Mastercard | Amex | RuPay. */
  network?: string | null
  /** Issuing bank for fallback detection on cards. */
  bank?: string | null
  size?: Size
  className?: string
}) {
  if (kind === 'card') {
    const net = (network ?? '').toLowerCase()
    if (net.includes('master')) {
      return (
        <span
          className={cn('relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-[#1B1B20] ring-1 ring-line-soft', SIZE_CLS[size], className)}
          aria-hidden
        >
          <span className="flex -space-x-[7px]">
            <span className="h-4 w-4 rounded-full bg-[#EB001B]" />
            <span className="h-4 w-4 rounded-full bg-[#F79E1B] opacity-90" />
          </span>
        </span>
      )
    }
    if (net.includes('visa')) return <Tile label="VISA" bg="#1A1F71" fg="#FFFFFF" size={size} className={cn('italic tracking-widest', className)} />
    if (net.includes('amex') || net.includes('american')) return <Tile label="AMEX" bg="#2E77BC" fg="#FFFFFF" size={size} className={className} />
    if (net.includes('rupay')) {
      return (
        <span
          className={cn('inline-flex shrink-0 select-none items-center justify-center bg-[#F2F2F4] font-extrabold italic tracking-tight', SIZE_CLS[size], size === 'sm' ? 'text-[9px]' : 'text-[11px]', className)}
          aria-hidden
        >
          <span className="text-[#00A651]">Ru</span>
          <span className="text-[#F26522]">pay</span>
        </span>
      )
    }
    const style = bankStyle(bank || name || '')
    if (bank || name) return <Tile {...style} size={size} className={className} />
    return (
      <span className={cn('inline-flex shrink-0 items-center justify-center bg-[#9B8CFF]/15 text-[#9B8CFF]', SIZE_CLS[size], className)} aria-hidden>
        <CreditCard className="h-1/2 w-1/2" />
      </span>
    )
  }

  if (kind === 'wallet') {
    const style = walletStyle(id, name)
    if (style) return <Tile {...style} size={size} className={className} />
    return (
      <span className={cn('inline-flex shrink-0 items-center justify-center bg-[#3EE6B0]/15 text-[#3EE6B0]', SIZE_CLS[size], className)} aria-hidden>
        <Wallet className="h-1/2 w-1/2" />
      </span>
    )
  }

  return <Tile {...bankStyle(name ?? '')} size={size} className={className} />
}
