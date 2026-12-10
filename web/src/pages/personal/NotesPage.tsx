import { useEffect, useMemo, useState } from 'react'
import { Folder, FolderOpen, Lock, Pin, PinOff, Plus, Search, Trash2, Undo2, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useNotes, useUpsertNote, useDeleteNote } from '../../hooks/data/usePersonal'
import { useNotesV2, useNoteFolders, useUpsertNoteV2, useDeleteNoteV2, useCreateFolder } from '../../hooks/data/useNotesV2'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { ConfirmDialog } from '../../components/ui/Modal'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import type { Note } from '../../types'

const ALL = 'All Notes'
const DELETED = 'Recently Deleted'

function folderOf(n: Note): string {
  return n.deleted_at ? DELETED : n.folder || 'Notes'
}

function timeLabel(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
  }
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
}

export function NotesPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const { data: legacyNotes, isLoading: legacyLoading } = useNotes(userId)
  const upsert = useUpsertNote(userId)
  const del = useDeleteNote(userId)

  // Dual-store sync: the phone writes NotesV2 (`note`/`folder`) when its
  // feature flag is on, legacy `notes` otherwise. Prefer v2 whenever it has
  // rows so web edits land where the phone reads them — no silent divergence.
  const { data: v2Rows, isLoading: v2Loading } = useNotesV2(userId)
  const { data: v2Folders } = useNoteFolders(userId)
  const upsertV2 = useUpsertNoteV2(userId)
  const deleteV2 = useDeleteNoteV2(userId)
  const createFolder = useCreateFolder(userId)
  const useV2 = (v2Rows ?? []).length > 0
  const isLoading = legacyLoading || v2Loading

  const lockedIds = useMemo(
    () => new Set((v2Rows ?? []).filter((n) => n.locked).map((n) => n.id)),
    [v2Rows],
  )
  const folderNameById = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of v2Folders ?? []) m.set(f.id, f.name)
    return m
  }, [v2Folders])
  const folderIdByName = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of v2Folders ?? []) m.set(f.name, f.id)
    return m
  }, [v2Folders])

  const notes: Note[] = useMemo(() => {
    if (!useV2) return legacyNotes ?? []
    return (v2Rows ?? []).map((n) => ({
      id: n.id,
      user_id: n.user_id,
      title: n.title || 'New Note',
      content: n.locked ? '' : n.body_md,
      folder: (n.folder_id && folderNameById.get(n.folder_id)) || 'Notes',
      pinned: n.pinned,
      deleted_at: n.deleted_at ?? null,
      created_at: n.created_at,
      updated_at: n.updated_at,
    }))
  }, [useV2, v2Rows, legacyNotes, folderNameById])

  const [openFolder, setOpenFolder] = useState<string>(ALL)
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  // Folders with counts
  const folders = useMemo(() => {
    const alive = (notes ?? []).filter((n) => !n.deleted_at)
    const counts = new Map<string, number>()
    for (const n of alive) {
      const f = n.folder || 'Notes'
      counts.set(f, (counts.get(f) ?? 0) + 1)
    }
    const custom = [...counts.keys()].filter((f) => f !== 'Notes').sort()
    const out: Array<{ name: string; count: number }> = [{ name: ALL, count: alive.length }]
    for (const f of custom) out.push({ name: f, count: counts.get(f) ?? 0 })
    out.push({ name: 'Notes', count: counts.get('Notes') ?? 0 })
    out.push({ name: DELETED, count: (notes ?? []).filter((n) => n.deleted_at).length })
    return out
  }, [notes])

  const visible = useMemo(() => {
    let list = (notes ?? []).filter((n) =>
      openFolder === ALL ? !n.deleted_at : folderOf(n) === openFolder
    )
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter((n) => n.title.toLowerCase().includes(q) || (n.content ?? '').toLowerCase().includes(q))
    }
    return [...list].sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1
      return new Date(b.updated_at ?? b.created_at ?? 0).getTime() - new Date(a.updated_at ?? a.created_at ?? 0).getTime()
    })
  }, [notes, openFolder, search])

  const current = (notes ?? []).find((n) => n.id === selected) ?? null
  const [draft, setDraft] = useState<{ title: string; content: string }>({ title: '', content: '' })
  const [dirty, setDirty] = useState(false)

  /** Save title+body to whichever store is active (v2 preferred when present).
   *  Returns true only when the write completed — callers keep the dirty
   *  flag (and retry) on failure instead of silently losing the edit. */
  const saveNoteBody = async (id: string, title: string, content: string): Promise<boolean> => {
    try {
      if (useV2) {
        if (lockedIds.has(id)) return true
        await upsertV2.mutateAsync({ id, row: { title: title || 'New Note', body_md: content } })
      } else {
        await upsert.mutateAsync({
          id,
          row: { title: title || 'New Note', content, updated_at: new Date().toISOString() },
        })
      }
      return true
    } catch {
      toast.error('Failed to save note — your edits are kept, try again')
      return false
    }
  }

  const patchNote = (id: string, patch: { pinned?: boolean; deleted_at?: string | null }) => {
    if (useV2) {
      upsertV2.mutate({
        id,
        row: {
          ...(patch.pinned !== undefined ? { pinned: patch.pinned, pinned_at: patch.pinned ? new Date().toISOString() : null } : {}),
          ...(patch.deleted_at !== undefined ? { deleted_at: patch.deleted_at } : {}),
        },
      })
    } else {
      upsert.mutate({ id, row: { ...patch, updated_at: new Date().toISOString() } })
    }
  }

  // Debounced autosave while typing (Apple Notes parity)
  useEffect(() => {
    if (!dirty || !current) return
    const t = window.setTimeout(() => {
      void (async () => {
        const ok = await saveNoteBody(current.id, draft.title, draft.content)
        if (ok) setDirty(false)
      })()
    }, 1200)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty, current, useV2])

  const select = async (n: Note | null) => {
    if (dirty && current) {
      await saveNoteBody(current.id, draft.title, draft.content)
    }
    setSelected(n?.id ?? null)
    setDraft({ title: n?.title ?? '', content: n?.content ?? '' })
    setDirty(false)
  }

  const newNote = () => {
    const folder = openFolder !== ALL && openFolder !== DELETED ? openFolder : 'Notes'
    select(null)
    if (useV2) {
      upsertV2.mutate(
        { row: { title: 'New Note', body_md: '', folder_id: folderIdByName.get(folder) ?? null, pinned: false } },
        {
          onSuccess: (rowId) => {
            if (rowId) setSelected(rowId)
          },
        },
      )
    } else {
      upsert.mutate(
        { row: { title: 'New Note', content: '', folder, pinned: false, updated_at: new Date().toISOString() } },
        {
          onSuccess: (rowId) => {
            if (rowId) setSelected(rowId as string)
          },
        },
      )
    }
  }

  const togglePin = (n: Note) => patchNote(n.id, { pinned: !n.pinned })

  const trash = (n: Note) => {
    patchNote(n.id, { deleted_at: new Date().toISOString(), pinned: false })
    if (selected === n.id) setSelected(null)
  }
  const restore = (n: Note) => patchNote(n.id, { deleted_at: null })
  const [purgingNote, setPurgingNote] = useState<Note | null>(null)
  const purge = async (n: Note) => {
    try {
      if (useV2) await deleteV2.mutateAsync(n.id)
      else await del.mutateAsync(n.id)
      toast.success('Note deleted forever')
      if (selected === n.id) setSelected(null)
    } catch {
      toast.error('Failed to delete note')
    }
    setPurgingNote(null)
  }

  const [newFolderName, setNewFolderName] = useState('')
  const [addingFolder, setAddingFolder] = useState(false)
  const submitFolder = () => {
    const name = newFolderName.trim()
    if (!name) return
    createFolder.mutate(name, {
      onSuccess: (folder) => {
        setNewFolderName('')
        setAddingFolder(false)
        setOpenFolder(folder.name)
      },
    })
  }

  if (isLoading) return <Skeleton className="h-96 w-full" />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notes"
        subtitle={useV2 ? 'Folders · pinned · recently deleted · synced with phone Notes' : 'Folders · pinned · recently deleted · autosave'}
        action={
          <button
            onClick={newNote}
            className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black hover:bg-white/90"
          >
            <Plus className="h-3.5 w-3.5" /> New note
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_300px_1fr]">
        {/* Folders pane */}
        <div className="space-y-0.5 rounded-xl border border-white/10 bg-white/[0.02] p-2">
          {folders.map((f) => (
            <button
              key={f.name}
              onClick={() => { setOpenFolder(f.name); setSelected(null) }}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                openFolder === f.name ? 'bg-[#9B8CFF]/15 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white'
              )}
            >
              {openFolder === f.name ? (
                <FolderOpen className="h-4 w-4 text-[#9B8CFF]" />
              ) : (
                <Folder className={cn('h-4 w-4', f.name === DELETED ? 'text-white/30' : 'text-[#3EE6B0]')} />
              )}
              <span className="flex-1 truncate">{f.name}</span>
              <span className="text-xs text-white/30 tnum">{f.count}</span>
            </button>
          ))}
          {useV2 && (
            <div className="pt-2">
              {addingFolder ? (
                <div className="flex items-center gap-1.5 px-1">
                  <input
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitFolder()
                      if (e.key === 'Escape') setAddingFolder(false)
                    }}
                    placeholder="Folder name"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2 text-sm text-white outline-none"
                  />
                  <button onClick={submitFolder} className="rounded-lg bg-[#9B8CFF]/20 px-2 py-1.5 text-xs font-semibold text-white">
                    Add
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setAddingFolder(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-white/40 transition-colors hover:bg-white/5 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> New folder
                </button>
              )}
            </div>
          )}
        </div>

        {/* Notes list pane */}
        <div className="flex flex-col rounded-xl border border-white/10 bg-white/[0.02]">
          {openFolder !== DELETED && (
            <div className="flex items-center gap-2 border-b border-white/8 px-3 py-2.5">
              <Search className="h-3.5 w-3.5 text-white/30" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                className="flex-1 bg-transparent text-sm text-white/80 outline-none placeholder:text-white/25"
              />
              {search && (
                <button onClick={() => setSearch('')}><X className="h-3.5 w-3.5 text-white/30" /></button>
              )}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-1.5">
            {visible.length === 0 && (
              <p className="py-10 text-center text-sm text-white/25">
                {openFolder === DELETED ? 'Nothing deleted' : search ? 'No matches' : 'No notes'}
              </p>
            )}
            {visible.map((n) => (
              <button
                key={n.id}
                onClick={() => select(n)}
                className={cn(
                  'w-full rounded-lg px-3 py-2.5 text-left transition-colors',
                  selected === n.id ? 'bg-[#9B8CFF]/15' : 'hover:bg-white/5'
                )}
              >
                <div className="flex items-center gap-1.5">
                  {lockedIds.has(n.id) && <Lock className="h-3 w-3 shrink-0 text-[#FFB547]" />}
                  {n.pinned && <Pin className="h-3 w-3 shrink-0 text-[#FFB547]" />}
                  <span className="flex-1 truncate text-sm font-semibold text-white/85">{n.title || 'New Note'}</span>
                  <span className="text-[10px] text-white/30">{timeLabel(n.updated_at ?? n.created_at)}</span>
                </div>
                <p className="mt-0.5 truncate text-xs text-white/40">
                  {(n.content ?? '').replace(/\n+/g, ' ').trim() || 'No additional text'}
                </p>
                {n.deleted_at ? (
                  <div className="mt-1.5 flex gap-2">
                    <span
                      onClick={(e) => { e.stopPropagation(); restore(n) }}
                      className="flex items-center gap-1 rounded-md bg-[#3EE6B0]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#3EE6B0] hover:bg-[#3EE6B0]/20"
                    >
                      <Undo2 className="h-3 w-3" /> Recover
                    </span>
                    <span
                      onClick={(e) => { e.stopPropagation(); setPurgingNote(n) }}
                      className="flex items-center gap-1 rounded-md bg-[#FF4D66]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#FF4D66] hover:bg-[#FF4D66]/20"
                    >
                      <Trash2 className="h-3 w-3" /> Delete forever
                    </span>
                  </div>
                ) : (
                  <div className="mt-1.5 flex gap-2">
                    <span
                      onClick={(e) => { e.stopPropagation(); togglePin(n) }}
                      className="flex items-center gap-1 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold text-white/50 hover:bg-white/10"
                    >
                      {n.pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />} {n.pinned ? 'Unpin' : 'Pin'}
                    </span>
                    <span
                      onClick={(e) => { e.stopPropagation(); trash(n) }}
                      className="flex items-center gap-1 rounded-md bg-[#FF4D66]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#FF4D66] hover:bg-[#FF4D66]/20"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </span>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Editor pane */}
        <div className="rounded-xl border border-white/10 bg-white/[0.02]">
          {current ? (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5">
                <span className="text-xs text-white/35">{current.folder || 'Notes'}</span>
                <div className="flex items-center gap-3">
                  {!current.deleted_at && (
                    <button onClick={() => togglePin(current)} className="text-white/40 hover:text-[#FFB547]">
                      <Pin className={cn('h-4 w-4', current.pinned && 'text-[#FFB547]')} />
                    </button>
                  )}
                  {current.deleted_at ? (
                    <button onClick={() => restore(current)} className="flex items-center gap-1 text-xs text-[#3EE6B0] hover:underline">
                      <Undo2 className="h-3.5 w-3.5" /> Recover
                    </button>
                  ) : (
                    <button onClick={() => trash(current)} className="text-white/40 hover:text-[#FF4D66]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 space-y-3 p-5">
                {lockedIds.has(current.id) && (
                  <div className="flex items-center gap-2 rounded-xl bg-[#FFB547]/10 px-3 py-2 text-xs font-medium text-[#FFB547]">
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    Locked on your phone — unlock it there to read or edit. The web never sees the cipher text.
                  </div>
                )}
                <input
                  value={draft.title}
                  disabled={lockedIds.has(current.id)}
                  onChange={(e) => { setDraft((d) => ({ ...d, title: e.target.value })); setDirty(true) }}
                  className="w-full bg-transparent text-xl font-bold text-white outline-none disabled:opacity-60"
                  placeholder="Title"
                />
                <textarea
                  value={draft.content}
                  disabled={lockedIds.has(current.id)}
                  onChange={(e) => { setDraft((d) => ({ ...d, content: e.target.value })); setDirty(true) }}
                  className="min-h-[280px] w-full resize-none bg-transparent text-sm leading-relaxed text-white/80 outline-none disabled:opacity-60"
                  placeholder={lockedIds.has(current.id) ? 'Locked note' : 'Start writing…'}
                />
              </div>
              {dirty && (
                <div className="border-t border-white/8 px-5 py-2 text-[11px] text-white/30">
                  Saving on switch… (autosave)
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-full min-h-[280px] items-center justify-center">
              <EmptyState icon={Plus} title="No note selected" subtitle="Pick a note or create a new one" />
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!purgingNote}
        onClose={() => setPurgingNote(null)}
        onConfirm={() => purgingNote && void purge(purgingNote)}
        title="Delete forever?"
        message={`“${purgingNote?.title || 'New Note'}” will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete forever"
        loading={del.isPending || deleteV2.isPending}
      />
    </div>
  )
}
