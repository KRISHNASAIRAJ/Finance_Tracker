import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUp, ChefHat, MessagesSquare, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useMealLogs, useUpsertMealLog, useDeleteMealLog, useRecipes } from '../../hooks/data/usePersonal'
import { useAnalyzeMealText, useMealManage, type ProposedMealChange, type MealManageResult } from '../../hooks/useAI'
import { PageHeader, EmptyState, Skeleton } from '../../components/ui/Shared'
import { Button } from '../../components/ui/Button'
import { Card, CardBody, CardHeader } from '../../components/ui/Card'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import { istDateString } from '../../lib/istDate'
import type { MealFoodItem, MealType, Recipe } from '../../types'

/**
 * MealChatPage — mobile MealChat + QuickMeals parity on web.
 * Quick meals: one-tap logging from the Recipes library (macros estimated
 * by the same ai-meal-log analyzer the phone uses).
 * Chat: "add a banana to lunch" → AI proposes structured changes → you
 * review and confirm before anything is applied to today's log.
 */

const SLOTS: Array<{ key: MealType; label: string }> = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snack', label: 'Snack' },
  { key: 'dinner', label: 'Dinner' },
]

const QUICK_PROMPTS = ['Add a banana to lunch', 'Remove something from today', 'Make dinner higher protein']

function parseList(raw?: string | null): string[] {
  if (!raw) return []
  try {
    const p = JSON.parse(raw)
    return Array.isArray(p) ? p.map(String) : []
  } catch {
    return raw.split('\n').map((s) => s.trim()).filter(Boolean)
  }
}

function parseItems(items: unknown): MealFoodItem[] {
  if (!items) return []
  if (Array.isArray(items)) return items as MealFoodItem[]
  try {
    const p = JSON.parse(String(items))
    return Array.isArray(p) ? (p as MealFoodItem[]) : []
  } catch {
    return []
  }
}

interface ChatMsg {
  id: number
  role: 'user' | 'assistant'
  text: string
}

export function MealChatPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const today = istDateString()
  const { data: logs, isLoading: logsLoading } = useMealLogs(userId)
  const { data: recipes, isLoading: recipesLoading } = useRecipes(userId)
  const upsertMeal = useUpsertMealLog(userId)
  const deleteMeal = useDeleteMealLog(userId)
  const analyze = useAnalyzeMealText()
  const manage = useMealManage()

  // ── Quick meals ──────────────────────────────────────────
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null)
  const [mealType, setMealType] = useState<MealType>('lunch')
  const [portion, setPortion] = useState<1 | 0.5>(1)
  const [baseMacros, setBaseMacros] = useState<{ calories: number; protein: number; carbs: number; fat: number } | null>(null)
  const [estimating, setEstimating] = useState(false)

  // ── Chat ─────────────────────────────────────────────────
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [proposed, setProposed] = useState<ProposedMealChange[]>([])
  const [applying, setApplying] = useState(false)
  const msgSeq = useRef(0)
  const scrollRef = useRef<HTMLDivElement>(null)

  const dayEntries = useMemo(
    () => (logs ?? []).filter((l) => (l.date ?? '').slice(0, 10) === today),
    [logs, today],
  )

  const openRecipe = async (recipe: Recipe) => {
    setSelectedRecipe(recipe)
    setPortion(1)
    setBaseMacros(null)
    setEstimating(true)
    try {
      const ingredients = parseList(recipe.ingredients)
      const result = await analyze.mutateAsync({
        text: `${recipe.title}${ingredients.length ? ` (${ingredients.join(', ')})` : ''}`,
      })
      const first = result.items?.[0]
      if (first) {
        setBaseMacros({
          calories: first.calories ?? 0,
          protein: first.protein ?? 0,
          carbs: first.carbs ?? 0,
          fat: first.fat ?? 0,
        })
      } else if (recipe.calories) {
        setBaseMacros({ calories: recipe.calories, protein: 0, carbs: 0, fat: 0 })
      }
    } catch {
      if (recipe.calories) setBaseMacros({ calories: recipe.calories, protein: 0, carbs: 0, fat: 0 })
    } finally {
      setEstimating(false)
    }
  }

  const logQuickMeal = async () => {
    if (!selectedRecipe) return
    const base = baseMacros ?? { calories: selectedRecipe.calories ?? 0, protein: 0, carbs: 0, fat: 0 }
    try {
      await upsertMeal.mutateAsync({
        row: {
          date: today,
          meal_type: mealType,
          items: [
            {
              name: selectedRecipe.title,
              quantity: portion === 1 ? '1 serving' : '0.5 serving',
              calories: Math.round(base.calories * portion),
              protein: Math.round(base.protein * portion * 10) / 10,
              carbs: Math.round(base.carbs * portion * 10) / 10,
              fat: Math.round(base.fat * portion * 10) / 10,
            },
          ],
          notes: 'Quick meal from recipes',
        },
      })
      toast.success(`${selectedRecipe.title} logged to ${mealType}`)
    } catch {
      toast.error('Failed to log meal')
    }
  }

  // ── Chat ─────────────────────────────────────────────────
  const pushMsg = (role: ChatMsg['role'], text: string) => {
    msgSeq.current += 1
    const id = msgSeq.current
    setMessages((m) => [...m.slice(-29), { id, role, text }])
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }))
  }

  const buildTodayContext = () => {
    if (dayEntries.length === 0) return 'No meals logged for this day yet.'
    const lines: string[] = []
    for (const entry of dayEntries) {
      lines.push(`${entry.meal_type.toUpperCase()} (entryId: ${entry.id}):`)
      for (const item of parseItems(entry.items)) {
        lines.push(`- ${item.name} (${item.quantity}) — ${item.calories} kcal, P${item.protein} C${item.carbs} F${item.fat}`)
      }
    }
    return lines.join('\n')
  }

  const sendChat = async (raw?: string) => {
    const text = (raw ?? input).trim()
    if (!text || manage.isPending) return
    setInput('')
    pushMsg('user', text)
    setProposed([])
    try {
      const conversation = messages.map((m) => ({ role: m.role, content: m.text }))
      const currentItems = dayEntries.flatMap((e) => parseItems(e.items))
      const result: MealManageResult = await manage.mutateAsync({
        text,
        todayContext: buildTodayContext(),
        conversation,
        currentItems,
      })
      pushMsg('assistant', result.message || 'Here is what I propose:')
      if (result.proposedChanges?.length) setProposed(result.proposedChanges)
    } catch {
      pushMsg('assistant', 'The meal AI could not be reached. Check your connection and try again.')
    }
  }

  const applyProposed = async () => {
    setApplying(true)
    try {
      const adds = new Map<MealType, MealFoodItem[]>()
      for (const change of proposed) {
        if (change.type === 'add' && change.mealType) {
          const list = adds.get(change.mealType) ?? []
          list.push(...change.items)
          adds.set(change.mealType, list)
        } else if (change.type === 'modify' && change.entryId) {
          const entry = dayEntries.find((e) => e.id === change.entryId)
          if (entry) {
            await upsertMeal.mutateAsync({
              id: entry.id,
              row: { date: entry.date, meal_type: entry.meal_type, items: change.items, notes: entry.notes ?? null },
            })
          }
        } else if (change.type === 'delete' && change.entryId) {
          await deleteMeal.mutateAsync(change.entryId)
        }
      }
      for (const [slot, items] of adds) {
        // Merge into an existing entry for the same slot today when present.
        const existing = dayEntries.find((e) => e.meal_type === slot)
        if (existing) {
          await upsertMeal.mutateAsync({
            id: existing.id,
            row: {
              date: existing.date,
              meal_type: slot,
              items: [...parseItems(existing.items), ...items],
              notes: existing.notes ?? null,
            },
          })
        } else {
          await upsertMeal.mutateAsync({ row: { date: today, meal_type: slot, items, notes: 'Via meal chat' } })
        }
      }
      toast.success('Changes applied to today’s log')
      setProposed([])
    } catch {
      toast.error('Could not apply all changes — check the log')
    } finally {
      setApplying(false)
    }
  }

  const isLoading = logsLoading || recipesLoading

  return (
    <div className="fade-up space-y-5">
      <PageHeader
        eyebrow="Meals"
        title="Meal chat & quick meals"
        subtitle="Log from your recipes in one tap, or just tell the AI what to change"
      />

      {/* Quick meals */}
      <Card>
        <CardHeader title="Quick meals" subtitle="One-tap logging from your Recipes library" />
        <CardBody className="space-y-4">
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (recipes ?? []).length === 0 ? (
            <EmptyState
              icon={ChefHat}
              title="No recipes yet"
              subtitle="Save recipes first, then log them here in one tap."
              action={
                <Link to="/more/recipes">
                  <Button size="sm" variant="secondary">Open recipes</Button>
                </Link>
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {(recipes ?? []).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => void openRecipe(r)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors',
                      selectedRecipe?.id === r.id
                        ? 'border-transparent bg-[#F2F2F4] text-[#0A0A0C]'
                        : 'border-line-soft bg-card text-[#8E8E96] hover:text-[#F2F2F4]',
                    )}
                  >
                    {r.title}
                  </button>
                ))}
              </div>

              {selectedRecipe && (
                <div className="rounded-2xl bg-raised p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#F2F2F4]">{selectedRecipe.title}</p>
                      <p className="text-xs text-[#8E8E96]">
                        {estimating
                          ? 'Estimating macros…'
                          : baseMacros
                            ? `${Math.round(baseMacros.calories * portion)} kcal · P ${Math.round(baseMacros.protein * portion * 10) / 10}g · C ${Math.round(baseMacros.carbs * portion * 10) / 10}g · F ${Math.round(baseMacros.fat * portion * 10) / 10}g`
                            : 'Tap the recipe to estimate macros'}
                      </p>
                    </div>
                    <div className="flex gap-1 rounded-full bg-card p-1">
                      {([1, 0.5] as const).map((p) => (
                        <button
                          key={p}
                          onClick={() => setPortion(p)}
                          className={cn(
                            'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                            portion === p ? 'bg-[#F2F2F4] text-[#0A0A0C]' : 'text-[#8E8E96]',
                          )}
                        >
                          {p === 1 ? '1 serving' : '½ serving'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div className="w-40">
                      <Field.Select
                        label="Meal"
                        value={mealType}
                        onChange={(e) => setMealType(e.target.value as MealType)}
                        options={SLOTS.map((s) => ({ value: s.key, label: s.label }))}
                      />
                    </div>
                    <Button size="sm" className="gap-1.5" onClick={() => void logQuickMeal()} loading={upsertMeal.isPending}>
                      <Plus className="h-4 w-4" /> Log meal
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>

      {/* Chat */}
      <Card>
        <CardHeader
          title="Meal chat"
          subtitle="Ask like “add a banana to lunch” — changes are proposed first, applied only when you confirm"
        />
        <CardBody className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                onClick={() => void sendChat(q)}
                className="rounded-full border border-line-soft bg-raised px-3 py-1.5 text-xs text-[#8E8E96] transition-colors hover:text-[#F2F2F4]"
              >
                {q}
              </button>
            ))}
          </div>

          <div ref={scrollRef} className="max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
            {messages.length === 0 && (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <MessagesSquare className="h-8 w-8 text-white/15" />
                <p className="text-sm text-[#8E8E96]">Tell me what to change in today’s food log.</p>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-row px-4 py-2.5 text-sm leading-relaxed',
                    m.role === 'user'
                      ? 'rounded-br-md bg-[#9B8CFF]/25 text-[#F2F2F4]'
                      : 'rounded-bl-md border border-line-soft bg-raised text-[#F2F2F4]',
                  )}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {manage.isPending && (
              <div className="flex items-center gap-2 text-sm text-[#8E8E96]">
                <Sparkles className="h-4 w-4 animate-pulse text-[#9B8CFF]" /> Thinking about today’s log…
              </div>
            )}
          </div>

          {proposed.length > 0 && (
            <div className="rounded-2xl border border-[#9B8CFF]/30 bg-[#9B8CFF]/8 p-4">
              <p className="eyebrow text-[#9B8CFF]">Proposed changes</p>
              <div className="mt-2.5 space-y-2">
                {proposed.map((c, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-sm">
                    {c.type === 'delete' ? (
                      <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D66]" />
                    ) : (
                      <Plus className="mt-0.5 h-4 w-4 shrink-0 text-[#3EE6B0]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[#F2F2F4]">
                        <span className="font-semibold capitalize">{c.type}</span>
                        {c.mealType ? ` · ${c.mealType}` : ''}
                        {c.items?.length ? ` — ${c.items.map((it) => `${it.name} (${it.quantity})`).join(', ')}` : ''}
                      </p>
                      {c.reason && <p className="text-xs text-[#8E8E96]">{c.reason}</p>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => void applyProposed()} loading={applying}>
                  Apply changes
                </Button>
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setProposed([])}>
                  <X className="h-3.5 w-3.5" /> Discard
                </Button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-full border border-line-soft bg-raised p-1.5 pl-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void sendChat()
              }}
              placeholder="Add a banana to lunch…"
              className="min-w-0 flex-1 bg-transparent px-2 text-sm text-[#F2F2F4] outline-none placeholder:text-[#55555C]"
            />
            <button
              onClick={() => void sendChat()}
              disabled={!input.trim() || manage.isPending}
              aria-label="Send"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#9B8CFF] text-[#0A0A0C] transition-all hover:brightness-110 disabled:opacity-40"
            >
              <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
            </button>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}
