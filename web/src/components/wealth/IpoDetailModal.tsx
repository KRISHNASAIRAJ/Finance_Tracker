import { Modal } from '../ui/Modal'
import type { Ipo, IpoStatus } from '../../lib/ipoFeed'
import type { IpoMarket } from '../../lib/ipoMarket'

function times(v: number | null | undefined): string {
  return v === null || v === undefined ? '--' : `${v}×`
}

function statusText(status: IpoStatus): string {
  if (status === 'open') return 'Open'
  if (status === 'upcoming') return 'Upcoming'
  if (status === 'awaiting') return 'Awaiting allotment'
  return 'Listed'
}

function SubRow({
  label,
  value,
  strong,
}: {
  label: string
  value: number | null
  strong?: boolean
}) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={strong ? 'text-sm font-semibold text-white' : 'text-xs text-white/50'}>
        {label}
      </span>
      <span
        className={
          strong ? 'text-lg font-bold text-[#FF7A7A]' : 'text-xs font-medium text-white/70'
        }
      >
        {times(value)}
      </span>
    </div>
  )
}

/** Tapped IPO: live GMP plus the category-wise subscription as of the last refresh. */
export function IpoDetailModal({
  ipo,
  status,
  market,
  onClose,
}: {
  ipo: Ipo | null
  status: IpoStatus
  market?: IpoMarket
  onClose: () => void
}) {
  const sub = market?.subscription ?? null
  const hasMarket = !!market && (market.gmp !== null || !!sub)

  return (
    <Modal
      open={!!ipo}
      onClose={onClose}
      title={ipo?.name ?? 'IPO'}
      subtitle={`Mainboard${ipo?.symbol ? ` · ${ipo.symbol}` : ''} · ${statusText(status)}`}
    >
      <div className="space-y-4">
        {market && market.gmp !== null && (
          <div className="rounded-row bg-[#EB0028]/10 p-4">
            <p className="text-[9px] font-semibold uppercase tracking-widest text-white/40">
              Grey market premium
            </p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-white">
                {market.gmp > 0 ? '+' : ''}₹{market.gmp.toLocaleString('en-IN')}
              </span>
              {market.gmpPct !== null && (
                <span className="text-sm font-semibold text-[#FF7A7A]">
                  {market.gmpPct > 0 ? '+' : ''}
                  {market.gmpPct}%
                </span>
              )}
            </p>
            <p className="mt-1 text-[11px] text-white/40">
              over the upper price band
              {market.gmpUpdatedAt ? ` · updated ${market.gmpUpdatedAt}` : ''}
            </p>
          </div>
        )}

        {sub && (
          <div className="rounded-row bg-raised p-4">
            <div className="flex items-center justify-between">
              <p className="text-[9px] font-semibold uppercase tracking-widest text-white/40">
                Subscription
              </p>
              {sub.asOf && <p className="text-[10px] text-white/30">as of {sub.asOf}</p>}
            </div>
            <SubRow label="Total" value={sub.total} strong />
            <div className="my-1 h-px bg-white/10" />
            <SubRow label="QIB" value={sub.qib} />
            <SubRow label="NII" value={sub.nii} />
            <SubRow label="S-HNI" value={sub.shni} />
            <SubRow label="B-HNI" value={sub.bhni} />
            <SubRow label="Retail" value={sub.retail} />
          </div>
        )}

        {!hasMarket && (
          <p className="text-xs text-white/40">No live GMP or subscription figures for this issue yet.</p>
        )}

        <p className="text-[10px] leading-relaxed text-white/25">
          GMP is unofficial grey-market data, not a listing price forecast. Subscription figures
          are as published by the exchanges (via investorgain.com) and may lag.
        </p>
      </div>
    </Modal>
  )
}
