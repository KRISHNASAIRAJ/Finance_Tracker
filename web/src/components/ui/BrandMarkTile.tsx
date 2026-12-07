import { cn } from '../../lib/utils'
import { SIZE_CLS, type BrandStyle, type Size } from './brandMarkTypes'
import { SymbolMark } from './BrandMarkSymbols'

function fontSizeFor(label: string, size: Size): string {
  const len = label.length
  if (len <= 2) return size === 'lg' ? 'text-base' : size === 'md' ? 'text-sm' : 'text-xs'
  if (len === 3) return size === 'lg' ? 'text-sm' : size === 'md' ? 'text-[11px]' : 'text-[10px]'
  if (len <= 5) return size === 'lg' ? 'text-[11px]' : 'text-[9px]'
  return size === 'lg' ? 'text-[10px]' : 'text-[8px]'
}

export function Tile({
  label,
  bg,
  fg,
  symbol,
  image,
  size,
  className,
}: BrandStyle & { size: Size; className?: string }) {
  if (image) {
    return (
      <img
        src={image}
        alt=""
        aria-hidden
        className={cn('shrink-0 object-contain', SIZE_CLS[size], className)}
        style={{ backgroundColor: bg }}
      />
    )
  }
  const symbolSize =
    symbol === 'amazon' || symbol === 'hp'
      ? size === 'lg'
        ? 'text-xl'
        : size === 'md'
          ? 'text-base'
          : 'text-sm'
      : symbol === 'hdfc'
        ? size === 'lg'
          ? 'text-[13px]'
          : size === 'md'
            ? 'text-[10px]'
            : 'text-[8px]'
        : fontSizeFor(label, size)
  return (
    <span
      className={cn('inline-flex shrink-0 select-none items-center justify-center font-extrabold tracking-tight', SIZE_CLS[size], symbol ? symbolSize : fontSizeFor(label, size), className)}
      style={{
        background: `linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0) 45%, rgba(0,0,0,0.22)), ${bg}`,
        color: fg,
      }}
      aria-hidden
    >
      {symbol ? <SymbolMark symbol={symbol} /> : label}
    </span>
  )
}
