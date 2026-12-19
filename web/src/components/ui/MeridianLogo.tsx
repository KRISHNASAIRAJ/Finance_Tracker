/**
 * MeridianLogo — the Meridian mark at its final drawn state: a red half-sun
 * on the horizon, a vertical meridian line and two reflection lines. Same
 * geometry as the mobile launch animation.
 */
export function MeridianLogo({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.8)}
      viewBox="0 0 200 160"
      className={className}
      role="img"
      aria-label="Meridian"
    >
      <defs>
        <clipPath id="meridian-logo-clip">
          <rect x="0" y="0" width="200" height="92" />
        </clipPath>
      </defs>
      <circle cx="100" cy="92" r="32" fill="#EB0028" clipPath="url(#meridian-logo-clip)" />
      <line x1="100" y1="8" x2="100" y2="118" stroke="#F2F2F4" strokeWidth="2.4" />
      <rect x="14" y="90.75" width="172" height="2.5" rx="1.25" fill="#F2F2F4" />
      <rect x="65" y="105" width="70" height="3" rx="1.5" fill="#55555C" />
      <rect x="78" y="115" width="44" height="3" rx="1.5" fill="#55555C" />
    </svg>
  )
}
