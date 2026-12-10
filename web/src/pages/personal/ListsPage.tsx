import { useMemo, useState } from 'react'
import { Check, ExternalLink, Pencil, Plus, ShoppingBasket, ShoppingCart, Trash2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import {
  useBuyList,
  useUpsertBuyItem,
  useDeleteBuyItem,
  useGroceryList,
  useUpsertGroceryItem,
  useDeleteGroceryItem,
} from '../../hooks/data/useLists'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { ConfirmDialog, Modal } from '../../components/ui/Modal'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import { formatDate, paiseToRupees } from '../../lib/format'
import type { BuyListItem, GroceryItem } from '../../types'

function todayIst(): string {
  return new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)
}

type ListKind = 'buy' | 'grocery'
type AnyItem = BuyListItem | GroceryItem
const EMPTY_ITEMS: AnyItem[] = []

function dateChip(itemDate?: string | null, completed?: boolean) {
  if (!itemDate || completed) return null
  const today = todayIst()
  if (itemDate < today) {
    return <span className="rounded-full bg-[#EB0028]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FF4D66]">Due {formatDate(itemDate)}</span>
  }
  if (itemDate === today) {
    return <span className="rounded-full bg-[#FFB547]/15 px-2 py-0.5 text-[11px] font-semibold text-[#FFB547]">Today</span>
  }
  return <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-[#8E8E96]">{formatDate(itemDate)}</span>
}

export function BuyListPage() {
  return <ListPage kind="buy" />
}

export function GroceryListPage() {
  return <ListPage kind="grocery" />
}

function ListPage({ kind }: { kind: ListKind }) {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const isBuy = kind === 'buy'

  const buyQuery = useBuyList(userId)
  const groceryQuery = useGroceryList(userId)
  const items = (isBuy ? buyQuery.data : groceryQuery.data) ?? EMPTY_ITEMS
  const isLoading = isBuy ? buyQuery.isLoading : groceryQuery.isLoading

  const upsertBuy = useUpsertBuyItem(userId)
  const deleteBuy = useDeleteBuyItem(userId)
  const upsertGrocery = useUpsertGroceryItem(userId)
  const deleteGrocery = useDeleteGroceryItem(userId)

  const upsert = isBuy ? upsertBuy : upsertGrocery
  const remove = isBuy ? deleteBuy : deleteGrocery

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AnyItem | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [price, setPrice] = useState('')
  const [itemDate, setItemDate] = useState('')
  const [link, setLink] = useState('')
  const [notes, setNotes] = useState('')

  const { pending, done } = useMemo(
    () => ({
      pending: items.filter((i) => !i.completed),
      done: items.filter((i) => i.completed),
    }),
    [items],
  )
  const pendingTotal = pending.reduce((s, i) => s + (i.price ?? 0), 0)

  const resetForm = () => {
    setEditing(null)
    setName('')
    setQuantity('')
    setPrice('')
    setItemDate('')
    setLink('')
    setNotes('')
  }

  const openCreate = () => {
    resetForm()
    setFormOpen(true)
  }

  const openEdit = (item: AnyItem) => {
    setEditing(item)
    setName(item.name)
    setQuantity(isBuy ? '' : (item as GroceryItem).quantity ?? '')
    setPrice(item.price ? String(item.price / 100) : '')
    setItemDate(item.item_date ?? '')
    setLink(item.link ?? '')
    setNotes(item.notes ?? '')
    setFormOpen(true)
  }

  const save = async () => {
    if (!name.trim()) {
      toast.error('Item name required')
      return
    }
    const pricePaise = price.trim() ? Math.round(parseFloat(price) * 100) : 0
    if (!Number.isFinite(pricePaise) || pricePaise < 0) {
      toast.error('Enter a valid price (0 or more)')
      return
    }
    const cleanLink = link.trim()
    const normalizedLink = cleanLink && !/^https?:\/\//i.test(cleanLink) ? `https://${cleanLink}` : cleanLink
    setSaving(true)
    try {
      const row: Record<string, unknown> = {
        name: name.trim(),
        price: pricePaise,
        item_date: itemDate || null,
        link: normalizedLink || null,
        notes: notes.trim() || null,
      }
      if (!isBuy) row.quantity = quantity.trim()
      await upsert.mutateAsync({ id: editing?.id, row: row as never })
      toast.success(editing ? 'Item updated' : isBuy ? 'Added to Buy List' : 'Added to Grocery List')
      setFormOpen(false)
    } catch {
      toast.error('Failed to save item')
    } finally {
      setSaving(false)
    }
  }

  const toggle = async (item: AnyItem) => {
    try {
      await upsert.mutateAsync({ id: item.id, row: { completed: !item.completed } as never })
    } catch {
      toast.error('Failed to update item')
    }
  }

  const doDelete = async () => {
    if (!deleting) return
    try {
      await remove.mutateAsync(deleting)
      toast.success('Item deleted')
    } catch {
      toast.error('Failed to delete item')
    }
    setDeleting(null)
  }

  const renderItem = (item: AnyItem) => (
    <Card key={item.id} className={cn('group px-4 py-3.5', item.completed && 'opacity-60')}>
      <div className="flex items-center gap-3">
        <button
          onClick={() => void toggle(item)}
          aria-label={item.completed ? 'Mark not bought' : 'Mark bought'}
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-colors',
            item.completed
              ? 'border-transparent bg-[#3EE6B0] text-[#0A0A0C]'
              : 'border-checkbox text-transparent hover:border-[#3EE6B0] hover:text-[#3EE6B0]/50',
          )}
        >
          <Check className="h-4 w-4" strokeWidth={3} />
        </button>
        <div className="min-w-0 flex-1">
          <p className={cn('truncate text-sm font-medium text-[#F2F2F4]', item.completed && 'line-through')}>
            {item.name}
            {!isBuy && (item as GroceryItem).quantity ? (
              <span className="text-[#8E8E96]"> · {(item as GroceryItem).quantity}</span>
            ) : null}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {dateChip(item.item_date, item.completed)}
            {item.price > 0 && (
              <span className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-[#8E8E96] tnum">
                {paiseToRupees(item.price)}
              </span>
            )}
            {item.notes && <span className="truncate text-[11px] text-[#6E6E76]">{item.notes}</span>}
          </div>
        </div>
        {item.link && (
          <a
            href={/^https?:\/\//i.test(item.link) ? item.link : `https://${item.link}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg p-2 text-[#8E8E96] transition-colors hover:bg-raised hover:text-[#4DA3FF]"
            title="Open product link"
            aria-label="Open product link"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
        <div className="flex shrink-0 gap-1 opacity-100 lg:opacity-0 transition-opacity lg:group-hover:opacity-100 focus-within:opacity-100">
          <button onClick={() => openEdit(item)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#F2F2F4]" aria-label="Edit item">
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setDeleting(item.id)} className="rounded-lg p-1.5 text-[#6E6E76] hover:bg-raised hover:text-[#FF4D66]" aria-label="Delete item">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </Card>
  )

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        title={isBuy ? 'Buy list' : 'Grocery list'}
        subtitle={
          pendingTotal > 0
            ? `${pending.length} to buy · est. ${paiseToRupees(pendingTotal)}`
            : `${pending.length} to buy`
        }
        action={
          <Button size="sm" className="gap-1.5" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add item
          </Button>
        }
      />

      {isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={isBuy ? ShoppingCart : ShoppingBasket}
          title={isBuy ? 'Nothing to buy yet' : 'Grocery list is empty'}
          subtitle={isBuy ? 'Jot down anything you want to buy, with a price and a date.' : 'Build the run list with quantities before you head out.'}
          action={
            <Button size="sm" className="gap-1.5" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Add item
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          {pending.length > 0 && <div className="space-y-2.5">{pending.map(renderItem)}</div>}
          {done.length > 0 && (
            <div className="space-y-2.5">
              <p className="app-label">Bought ({done.length})</p>
              {done.map(renderItem)}
            </div>
          )}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit item' : isBuy ? 'Add to Buy List' : 'Add to Grocery List'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button loading={saving} onClick={save}>{editing ? 'Save' : 'Add item'}</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field.Input label="Item name" value={name} onChange={(e) => setName(e.target.value)} placeholder={isBuy ? 'e.g. Sunscreen' : 'e.g. Atta'} autoFocus />
          <div className="grid grid-cols-2 gap-3">
            {!isBuy && (
              <Field.Input label="Quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="e.g. 2 kg" />
            )}
            <Field.Input label="Price (₹)" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" inputMode="decimal" />
            <Field.Input label={isBuy ? 'Buy-by date' : 'Reminder date'} type="date" value={itemDate} onChange={(e) => setItemDate(e.target.value)} />
          </div>
          <Field.Input label="Product link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" inputMode="url" />
          <Field.Textarea label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Brand, store, variant…" />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={doDelete}
        title="Delete item"
        message="This item will be removed from the list."
        loading={remove.isPending}
      />
    </div>
  )
}
