import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Moon, Trash2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useSleepLogs, useDeleteSleepLog } from '../../hooks/data/usePersonal'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card, CardBody } from '../../components/ui/Card'
import { ConfirmDialog } from '../../components/ui/Modal'
import { toast } from '../../components/ui/Toast'
import type { SleepEntry } from '../../types'

/**
 * SleepHistoryPage — full night-by-night history (the Sleep tracker itself
 * shows only the latest 3 nights, with a View more link here).
 */

function durationHours(e: Pick<SleepEntry, 'start_time' | 'end_time'>): number {
  return Math.max(0, (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 3_600_000)
}

function formatDuration(h: number): string {
  const totalMin = Math.round(h * 60)
  const hh = Math.floor(totalMin / 60)
  const mm = totalMin % 60
  if (hh === 0) return `${mm}m`
  return mm === 0 ? `${hh}h` : `${hh}h ${mm}m`
}

export function SleepHistoryPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: entries, isLoading } = useSleepLogs(userId)
  const del = useDeleteSleepLog(userId)
  const [deleting, setDeleting] = useState<string | null>(null)

  const sorted = useMemo(
    () => [...(entries ?? [])].sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime()),
    [entries],
  )

  const doDelete = async () => {
    if (!deleting) return
    try {
      await del.mutateAsync(deleting)
      toast.success('Night deleted')
    } catch {
      toast.error('Failed to delete night')
    }
    setDeleting(null)
  }

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Sleep"
        title="Sleep history"
        subtitle={`${sorted.length} night${sorted.length === 1 ? '' : 's'} logged · newest first`}
        action={
          <Link to="/sleep">
            <Button size="sm" variant="secondary">Back to tracker</Button>
          </Link>
        }
      />

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Moon}
          title="No sleep logs yet"
          subtitle="Nights you log on the tracker will appear here."
          action={
            <Link to="/sleep">
              <Button size="sm" variant="secondary">Go to tracker</Button>
            </Link>
          }
        />
      ) : (
        <Card>
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left text-xs text-white/40">
                    <th className="px-5 py-3 font-medium">Night</th>
                    <th className="px-5 py-3 font-medium">Bed → Wake</th>
                    <th className="px-5 py-3 font-medium">Duration</th>
                    <th className="px-5 py-3 font-medium">Quality</th>
                    <th className="px-5 py-3 font-medium">Wakes</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((e) => {
                    const dur = durationHours(e)
                    return (
                      <tr key={e.id} className="group border-b border-white/5 last:border-0">
                        <td className="px-5 py-3 text-white/80">
                          {new Date(e.start_time).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                          {e.source?.startsWith('auto') && (
                            <span className="ml-2 rounded bg-[#9B8CFF]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#9B8CFF]">
                              {e.source === 'auto-motion' ? 'motion' : 'auto'}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-white/50">
                          {new Date(e.start_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} → {new Date(e.end_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className={`px-5 py-3 font-bold tnum ${dur < 6 ? 'text-[#FF4D66]' : dur >= 7 ? 'text-[#3EE6B0]' : 'text-white'}`}>
                          {formatDuration(dur)}
                        </td>
                        <td className="px-5 py-3 text-white/50">{e.quality ? `${e.quality}/5` : '—'}</td>
                        <td className="px-5 py-3 text-white/50">{e.interruptions ?? 0}</td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex justify-end gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
                            <Link
                              to="/sleep"
                              className="rounded-lg p-1.5 text-xs font-medium text-white/40 transition-colors hover:bg-white/10 hover:text-white"
                            >
                              Edit
                            </Link>
                            <button
                              onClick={() => setDeleting(e.id)}
                              className="rounded-lg p-1.5 text-white/30 transition-colors hover:bg-white/10 hover:text-[#FF4D66]"
                              aria-label="Delete night"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete this night?"
        message="This sleep entry will be permanently removed."
        loading={del.isPending}
      />
    </div>
  )
}
