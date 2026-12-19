import type { BrandStyle } from './brandMarkTypes'


/** Simplified original symbols (keyhole, smile arrow, parallelogram, swoosh…)
 *  drawn as inline SVG so tiles read as logos, not initials. */
export function SymbolMark({ symbol }: { symbol: NonNullable<BrandStyle['symbol']> }) {
  if (symbol === 'sbi') {
    // SBI: bright blue disc with the white keyhole slit breaking its base.
    return (
      <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden>
        <circle cx="12" cy="12" r="10.8" fill="#0B5BD7" />
        <circle cx="12" cy="11" r="3.3" fill="#FFFFFF" />
        <rect x="10.9" y="12.2" width="2.2" height="10.8" fill="#FFFFFF" />
      </svg>
    )
  }
  if (symbol === 'bob') {
    // Bank of Baroda: white speed-B on orange — B with diagonal slashes.
    return (
      <svg viewBox="0 0 24 24" className="h-[84%] w-[84%]" aria-hidden>
        <text x="12.6" y="17.5" textAnchor="middle" fontSize="17" fontWeight="900" fontStyle="italic" fill="#FFFFFF">
          B
        </text>
        <path d="M3.2 19.4 8.6 8.8h1.7L5.4 19.4zM6.4 20.2l7.6-8.6h1.7l-7.6 8.6zM8.8 20.4l10.6-5.5h1.9L11 20.4z" fill="#F26522" />
      </svg>
    )
  }
  if (symbol === 'phonepe') {
    // PhonePe: purple disc with the white Devanagari पे.
    return (
      <svg viewBox="0 0 24 24" className="h-full w-full" aria-hidden>
        <circle cx="12" cy="12" r="11.2" fill="#5F259F" />
        <text x="12" y="16.8" textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#FFFFFF">
          पे
        </text>
      </svg>
    )
  }
  if (symbol === 'bigbasket') {
    // BigBasket: overlapping red + black lowercase b's on lime.
    return (
      <span className="flex items-baseline leading-none" aria-hidden>
        <span className="font-black text-[#ED1C24]" style={{ fontSize: '1.55em' }}>b</span>
        <span className="-ml-[0.22em] font-black text-[#1A1A1A]" style={{ fontSize: '1.55em' }}>b</span>
      </span>
    )
  }
  if (symbol === 'axis') {
    // Axis Bank: tall slanted "A" stem + trapezoid foot, maroon on white.
    return (
      <svg viewBox="0 0 25 24" className="h-[84%] w-[84%]" aria-hidden>
        <path d="M13.4 2.2 17.6 8.6 12.3 21.8H5.8z" fill="#A0194B" />
        <path d="M13.9 13.2h6.9l3 8.6h-6.9z" fill="#A0194B" />
      </svg>
    )
  }
  if (symbol === 'hsbc') {
    // HSBC: red hexagon sail — white triangles left/right of center.
    return (
      <svg viewBox="0 0 32 20" className="w-[88%]" aria-hidden>
        <path d="M10 2h12l-6 8z" fill="#DB0011" />
        <path d="M10 18h12l-6-8z" fill="#DB0011" />
        <path d="M1 10l9-8v16z" fill="#DB0011" />
        <path d="M31 10l-9-8v16z" fill="#DB0011" />
        <path d="M10 2v16l6-8z" fill="#FFFFFF" />
        <path d="M22 18V2l-6 8z" fill="#FFFFFF" />
      </svg>
    )
  }
  if (symbol === 'amazon') {
    return (
      <span className="flex flex-col items-center leading-none">
        <span className="font-extrabold lowercase text-white">a</span>
        <svg viewBox="0 0 24 8" className="mt-[1px] w-[1.7em]" aria-hidden>
          <path d="M2 1.5C7 6.2 17 6.2 21.4 2" stroke="#FF9900" strokeWidth="2" fill="none" strokeLinecap="round" />
          <path d="M19.2.7 22 1.5 20.9 4.3Z" fill="#FF9900" />
        </svg>
      </span>
    )
  }
  if (symbol === 'hp') {
    // HP Pay: red HP over white PAY with the smile arc, on navy.
    return (
      <span className="flex flex-col items-center leading-none">
        <span className="font-black tracking-tight text-[#EE2A35]">HP</span>
        <span className="mt-[1px] font-extrabold tracking-[0.22em] text-white">PAY</span>
        <svg viewBox="0 0 24 8" className="mt-[1px] w-[2.1em]" aria-hidden>
          <path d="M1.5 1C6.5 6.5 17.5 6.5 22.5 1" stroke="#FFFFFF" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      </span>
    )
  }
  if (symbol === 'icici') {
    return (
      <svg viewBox="0 0 24 24" className="h-[82%] w-[82%]" aria-hidden>
        <circle cx="12" cy="4.8" r="2.7" fill="#F26522" />
        <path d="M8.4 20.6c-.5-5.4.7-9.8 3.6-9.8s4.1 4.4 3.6 9.8z" fill="#F26522" />
      </svg>
    )
  }
  // hdfc: four red corner brackets around the blue center square (on white)
  return (
    <svg viewBox="0 0 24 24" className="h-[86%] w-[86%]" aria-hidden>
      <path d="M2.5 2.5h7v3.2H5.7v3.8H2.5z" fill="#ED232A" />
      <path d="M21.5 2.5h-7v3.2h3.8v3.8h3.2z" fill="#ED232A" />
      <path d="M2.5 21.5h7v-3.2H5.7v-3.8H2.5z" fill="#ED232A" />
      <path d="M21.5 21.5h-7v-3.2h3.8v-3.8h3.2z" fill="#ED232A" />
      <rect x="9.3" y="9.3" width="5.4" height="5.4" fill="#004C8F" />
    </svg>
  )
}
