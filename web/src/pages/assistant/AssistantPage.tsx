import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowUp,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Fuel,
  IndianRupee,
  ListChecks,
  Mic,
  Sparkles,
  Square,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useAssistantParse, useAnalyzeMealText } from '../../hooks/useAI'
import { useTasks, useCreateTask, useUpdateTask, useDeleteTask, useToggleTask } from '../../hooks/data/useTasks'
import { useTransactions, useCreateTransaction } from '../../hooks/data/useTransactions'
import { useCreateReceivable } from '../../hooks/data/useReceivables'
import { useFixedExpenses, useUpdateFixedExpense } from '../../hooks/data/useFixedExpenses'
import { useVehicles, useFuelFills, useUpsertFuelFill, useUpsertMaintenance } from '../../hooks/data/useGarage'
import { useUpsertMealLog, useUpsertWeight, useHabitLogs, useUpsertHabitLog, useUpsertNote, useUpsertGoal2026, useUpsertCareerEvent } from '../../hooks/data/usePersonal'
import { useUpsertBuyItem, useUpsertGroceryItem, useUpsertEssential, useEssentials, ROUTINE_CATEGORIES } from '../../hooks/data/useLists'
import { usePeople, useUpsertPerson, nextDueAfter } from '../../hooks/data/usePeopleHealth'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../../lib/categoryMap'
import { HABITS, parseHabits, todayKey } from '../../lib/habits'
import { istMonthKey } from '../../lib/istDate'
import { supabase } from '../../lib/supabase'
import { paiseToRupees } from '../../lib/format'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { toast } from '../../components/ui/Toast'
import { cn } from '../../lib/utils'
import type { Task } from '../../types'

/**
 * AssistantPage — web twin of the mobile AI Assistant (voice + text).
 * The `ai-assistant` edge function parses the utterance into intent+fields
 * (it never touches data); this page asks for anything missing, shows an
 * editable CHECK-AND-CONFIRM preview, and only then executes through the
 * same data hooks every other page uses. Undo is offered after each action.
 */

type FieldType = 'text' | 'number' | 'money' | 'date' | 'datetime' | 'time' | 'select' | 'textarea'

interface FieldSpec {
  name: string
  label: string
  type: FieldType
  required?: boolean
  options?: Array<{ value: string; label: string }>
  placeholder?: string
}

interface IntentSpec {
  label: string
  fields: FieldSpec[]
  view?: string
  viewLabel?: string
}

const PRIORITIES = ['urgent', 'high', 'medium', 'low'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))
const RECURRENCE = ['none', 'daily', 'weekdays', 'weekly', 'monthly'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))
const PAYMENTS = ['upi', 'card', 'cash', 'bank'].map((v) => ({ value: v, label: v.toUpperCase() }))
const MEAL_TYPES = ['breakfast', 'lunch', 'snack', 'dinner'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }))

const INTENTS: Record<string, IntentSpec> = {
  'task.add': {
    label: 'Add task',
    view: '/tasks',
    viewLabel: 'Tasks',
    fields: [
      { name: 'title', label: 'Task', type: 'text', required: true, placeholder: 'e.g. Wash clothes' },
      { name: 'dueDateTime', label: 'Date & time', type: 'datetime', required: true },
      { name: 'description', label: 'Details', type: 'text' },
      { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES },
      { name: 'recurrence', label: 'Repeat', type: 'select', options: RECURRENCE },
    ],
  },
  'task.update': {
    label: 'Update task',
    view: '/tasks',
    viewLabel: 'Tasks',
    fields: [
      { name: 'targetName', label: 'Task to update', type: 'text' },
      { name: 'title', label: 'New title', type: 'text' },
      { name: 'dueDateTime', label: 'New date & time', type: 'datetime' },
      { name: 'description', label: 'New details', type: 'text' },
      { name: 'priority', label: 'New priority', type: 'select', options: PRIORITIES },
      { name: 'recurrence', label: 'Repeat', type: 'select', options: RECURRENCE },
    ],
  },
  'task.reschedule': {
    label: 'Reschedule task',
    view: '/tasks',
    viewLabel: 'Tasks',
    fields: [
      { name: 'targetName', label: 'Task', type: 'text' },
      { name: 'dueDateTime', label: 'New date & time', type: 'datetime', required: true },
    ],
  },
  'task.complete': { label: 'Complete task', view: '/tasks', viewLabel: 'Tasks', fields: [{ name: 'targetName', label: 'Task', type: 'text' }] },
  'task.delete': { label: 'Delete task', view: '/tasks', viewLabel: 'Tasks', fields: [{ name: 'targetName', label: 'Task', type: 'text' }] },
  'finance.addExpense': {
    label: 'Add expense',
    view: '/finance/transactions',
    viewLabel: 'Transactions',
    fields: [
      { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
      { name: 'name', label: 'What for', type: 'text', placeholder: 'e.g. Grocery at DMart' },
      { name: 'category', label: 'Category', type: 'select', options: EXPENSE_CATEGORIES.map((c) => ({ value: c.name, label: c.name })) },
      { name: 'paymentMode', label: 'Paid via', type: 'select', options: PAYMENTS },
      { name: 'dateISO', label: 'Date', type: 'date' },
      { name: 'note', label: 'Note', type: 'text' },
    ],
  },
  'finance.addIncome': {
    label: 'Add income',
    view: '/finance/transactions',
    viewLabel: 'Transactions',
    fields: [
      { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
      { name: 'name', label: 'Source', type: 'text', placeholder: 'e.g. Salary' },
      { name: 'category', label: 'Category', type: 'select', options: INCOME_CATEGORIES.map((c) => ({ value: c.name, label: c.name })) },
      { name: 'paymentMode', label: 'Received via', type: 'select', options: PAYMENTS },
      { name: 'dateISO', label: 'Date', type: 'date' },
      { name: 'note', label: 'Note', type: 'text' },
    ],
  },
  'finance.addLent': {
    label: 'Add lent / borrowed',
    view: '/finance/lent',
    viewLabel: 'Lent & borrowed',
    fields: [
      { name: 'personName', label: 'Person', type: 'text', required: true },
      { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
      { name: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'lent', label: 'Lent' }, { value: 'borrowed', label: 'Borrowed' }] },
      { name: 'dueDate', label: 'Due date', type: 'date' },
      { name: 'note', label: 'Note', type: 'text' },
    ],
  },
  'finance.markFixedPaid': {
    label: 'Mark bill paid',
    view: '/finance/fixed',
    viewLabel: 'Fixed expenses',
    fields: [{ name: 'targetName', label: 'Bill', type: 'text' }],
  },
  'finance.querySpend': {
    label: 'Spending',
    fields: [
      { name: 'category', label: 'Category', type: 'text', placeholder: 'Optional — all categories' },
      { name: 'period', label: 'Period', type: 'select', options: [{ value: 'thisMonth', label: 'This month' }, { value: 'lastMonth', label: 'Last month' }, { value: 'today', label: 'Today' }] },
    ],
  },
  'garage.addFuel': {
    label: 'Add fuel fill',
    view: '/garage/fuel',
    viewLabel: 'Fuel fills',
    fields: [
      { name: 'vehicleName', label: 'Vehicle', type: 'text', required: true },
      { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
      { name: 'liters', label: 'Liters', type: 'number' },
      { name: 'odometer', label: 'Odometer (km)', type: 'number' },
      { name: 'station', label: 'Fuel station', type: 'text' },
      { name: 'dateISO', label: 'Date', type: 'date' },
    ],
  },
  'garage.addService': {
    label: 'Add vehicle service',
    view: '/garage/maintenance',
    viewLabel: 'Maintenance',
    fields: [
      { name: 'vehicleName', label: 'Vehicle', type: 'text', required: true },
      { name: 'serviceType', label: 'Service', type: 'text', required: true, placeholder: 'e.g. Oil change' },
      { name: 'amountRupees', label: 'Cost (₹)', type: 'money' },
      { name: 'odometer', label: 'Odometer (km)', type: 'number' },
      { name: 'dateISO', label: 'Date', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'meal.log': {
    label: 'Log meal',
    view: '/meals',
    viewLabel: 'Meals',
    fields: [
      { name: 'name', label: 'Food', type: 'text', required: true },
      { name: 'mealType', label: 'Meal', type: 'select', options: MEAL_TYPES },
      { name: 'dateISO', label: 'Date', type: 'date' },
    ],
  },
  'meal.logWeight': {
    label: 'Log weight',
    view: '/meals/weight',
    viewLabel: 'Weight',
    fields: [
      { name: 'weightKg', label: 'Weight (kg)', type: 'number', required: true },
      { name: 'dateISO', label: 'Date', type: 'date' },
    ],
  },
  'habit.checkin': {
    label: 'Tick habit',
    view: '/habits',
    viewLabel: 'Habits',
    fields: [{ name: 'habitName', label: 'Habit', type: 'select', required: true, options: HABITS.map((h) => ({ value: h.label, label: `${h.emoji} ${h.label}` })) }],
  },
  'personal.addBuy': {
    label: 'Add to Buy List',
    view: '/more/buy-list',
    viewLabel: 'Buy list',
    fields: [
      { name: 'name', label: 'Item', type: 'text', required: true },
      { name: 'priceRupees', label: 'Price (₹)', type: 'money' },
      { name: 'dateISO', label: 'Remind on', type: 'date' },
      { name: 'link', label: 'Link', type: 'text' },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'personal.addGrocery': {
    label: 'Add to Grocery List',
    view: '/more/grocery-list',
    viewLabel: 'Grocery list',
    fields: [
      { name: 'name', label: 'Item', type: 'text', required: true },
      { name: 'quantity', label: 'Quantity', type: 'text', placeholder: 'e.g. 2 kg' },
      { name: 'priceRupees', label: 'Price (₹)', type: 'money' },
      { name: 'dateISO', label: 'Remind on', type: 'date' },
      { name: 'link', label: 'Link', type: 'text' },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'personal.addEssential': {
    label: 'Add essential',
    view: '/more/essentials',
    viewLabel: 'Routine essentials',
    fields: [
      { name: 'name', label: 'Item', type: 'text', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ROUTINE_CATEGORIES.map((c) => ({ value: c, label: c })) },
      { name: 'brand', label: 'Brand / size', type: 'text' },
      { name: 'priceRupees', label: 'Price (₹)', type: 'money' },
      { name: 'link', label: 'Link', type: 'text' },
      { name: 'reminderDate', label: 'Reminder date', type: 'date' },
      { name: 'reminderTime', label: 'Reminder time', type: 'time' },
      { name: 'repeatDays', label: 'Repeat every (days)', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'personal.addNote': {
    label: 'Add note',
    view: '/more/notes',
    viewLabel: 'Notes',
    fields: [
      { name: 'title', label: 'Title', type: 'text' },
      { name: 'content', label: 'Note', type: 'textarea', required: true },
    ],
  },
  'personal.addGoal': {
    label: 'Add 2026 goal',
    view: '/more/goals',
    viewLabel: 'Goals 2026',
    fields: [{ name: 'name', label: 'Goal', type: 'text', required: true }],
  },
  'people.add': {
    label: 'Add person',
    view: '/more/people',
    viewLabel: 'People',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      {
        name: 'cadence',
        label: 'Cadence',
        type: 'select',
        options: [
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'days_45', label: 'Every 45 days' },
          { value: 'custom', label: 'Custom' },
        ],
      },
      { name: 'intervalDays', label: 'Custom interval (days)', type: 'number' },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'people.markContacted': {
    label: 'Mark contacted',
    view: '/more/people',
    viewLabel: 'People',
    fields: [{ name: 'targetName', label: 'Person', type: 'text' }],
  },
  'career.addEvent': {
    label: 'Add career event',
    view: '/career',
    viewLabel: 'Career',
    fields: [
      { name: 'name', label: 'Event', type: 'text', required: true },
      { name: 'dateISO', label: 'Date', type: 'date' },
      { name: 'type', label: 'Type', type: 'select', options: [{ value: 'up', label: 'Milestone up' }, { value: 'down', label: 'Setback' }, { value: 'balance', label: 'Balance' }] },
      { name: 'notes', label: 'Notes', type: 'text' },
    ],
  },
  'medication.add': {
    label: 'Add medication',
    view: '/more/medications',
    viewLabel: 'Medications',
    fields: [
      { name: 'name', label: 'Medicine', type: 'text', required: true },
      { name: 'dosage', label: 'Dosage', type: 'text' },
      { name: 'timesText', label: 'Dose times', type: 'text', placeholder: '08:00, 20:00' },
    ],
  },
  'task.queryToday': { label: "Today's tasks", fields: [] },
  'nav.open': { label: 'Open', fields: [{ name: 'target', label: 'Where to', type: 'text' }] },
}

const SUGGESTIONS = [
  { icon: ListChecks, color: '#FF4D66', text: 'Add a task to wash clothes tomorrow at 6pm' },
  { icon: Wallet, color: '#4DA3FF', text: 'Log an expense of 450 rupees for lunch' },
  { icon: Fuel, color: '#FFB547', text: 'Add a fuel fill of 800 rupees' },
  { icon: IndianRupee, color: '#3EE6B0', text: 'How much did I spend this month?' },
  { icon: CalendarDays, color: '#9B8CFF', text: 'Remind me to buy shampoo next week' },
]

const NAV_ROUTES: Array<[string, string]> = [
  ['essential', '/more/essentials'],
  ['buy list', '/more/buy-list'],
  ['grocery', '/more/grocery-list'],
  ['medication', '/more/medications'],
  ['pill', '/more/medications'],
  ['people', '/more/people'],
  ['assistant', '/assistant'],
  ['notification', '/notifications'],
  ['habit', '/habits'],
  ['sleep', '/sleep'],
  ['meal planner', '/meals/planner'],
  ['diet', '/more/diet'],
  ['weight', '/meals/weight'],
  ['meal', '/meals'],
  ['career goal', '/career/goals'],
  ['career', '/career'],
  ['diary', '/diary'],
  ['note', '/more/notes'],
  ['goal', '/more/goals'],
  ['recipe', '/more/recipes'],
  ['offer', '/more/offers'],
  ['report', '/finance/reports'],
  ['daily report', '/more/daily-report'],
  ['combined', '/more/report'],
  ['monthly', '/finance/monthly'],
  ['cash', '/finance/cashflow'],
  ['weekly review', '/finance/weekly-review'],
  ['fixed', '/finance/fixed'],
  ['recurring', '/finance/fixed'],
  ['lent', '/finance/lent'],
  ['borrow', '/finance/lent'],
  ['bank', '/finance/accounts'],
  ['account', '/finance/accounts'],
  ['card', '/finance/cards'],
  ['transaction', '/finance/transactions'],
  ['finance', '/finance'],
  ['garage', '/garage'],
  ['fuel', '/garage/fuel'],
  ['maintenance', '/garage/maintenance'],
  ['service', '/garage/maintenance'],
  ['vehicle', '/garage'],
  ['wealth', '/wealth'],
  ['invest', '/wealth'],
  ['holding', '/wealth/holdings'],
  ['portfolio', '/wealth/history'],
  ['loan', '/wealth/loans'],
  ['task', '/tasks'],
  ['home', '/'],
]

interface Msg {
  id: number
  role: 'user' | 'bot'
  text: string
}

function str(fields: Record<string, unknown>, key: string): string {
  const v = fields[key]
  return v == null ? '' : String(v)
}
function num(fields: Record<string, unknown>, key: string): number {
  const v = Number(fields[key])
  return Number.isFinite(v) ? v : 0
}
function rupeesToPaise(v: unknown): number {
  return Math.round(Number(v) * 100) || 0
}

export function AssistantPage() {
  const { user } = useAuth()
  const userId = user?.id ?? ''
  const navigate = useNavigate()
  const parse = useAssistantParse()
  const analyzeMeal = useAnalyzeMealText()

  const { data: tasks } = useTasks(userId)
  const { data: txns } = useTransactions(userId)
  const { data: fixedList } = useFixedExpenses(userId)
  const { data: vehicles } = useVehicles(userId)
  const { data: fills } = useFuelFills(userId)
  const { data: people } = usePeople(userId)
  const { data: essentials } = useEssentials(userId)
  const { data: habitLogs } = useHabitLogs(userId)

  const createTask = useCreateTask(userId)
  const updateTask = useUpdateTask(userId)
  const deleteTask = useDeleteTask(userId)
  const toggleTask = useToggleTask(userId)
  const createTxn = useCreateTransaction(userId)
  const createRecv = useCreateReceivable(userId)
  const updateFixed = useUpdateFixedExpense(userId)
  const upsertFuel = useUpsertFuelFill(userId)
  const upsertMaint = useUpsertMaintenance(userId)
  const upsertMeal = useUpsertMealLog(userId)
  const upsertWeight = useUpsertWeight(userId)
  const upsertHabit = useUpsertHabitLog(userId)
  const upsertBuy = useUpsertBuyItem(userId)
  const upsertGrocery = useUpsertGroceryItem(userId)
  const upsertEssential = useUpsertEssential(userId)
  const upsertNote = useUpsertNote(userId)
  const upsertGoal = useUpsertGoal2026(userId)
  const upsertPerson = useUpsertPerson(userId)
  const upsertCareer = useUpsertCareerEvent(userId)

  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [intentId, setIntentId] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, unknown>>({})
  const [missing, setMissing] = useState<string[]>([])
  const [editingPreview, setEditingPreview] = useState(false)
  const [candidates, setCandidates] = useState<Task[]>([])
  const [doneText, setDoneText] = useState<string | null>(null)
  const [doneIsAnswer, setDoneIsAnswer] = useState(false)
  const [doneView, setDoneView] = useState<string | null>(null)
  const [doneLabel, setDoneLabel] = useState<string | null>(null)
  const [undoFn, setUndoFn] = useState<(() => Promise<void>) | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const recognitionRef = useRef<{ stop: () => void } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const def = intentId ? INTENTS[intentId] : undefined

  const msgSeqRef = useRef(0)
  const pushMsg = (role: Msg['role'], text: string) => {
    msgSeqRef.current += 1
    const id = msgSeqRef.current
    setMessages((m) => [...m.slice(-39), { id, role, text }])
  }

  const scrollBottom = () => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
    })
  }

  const buildContext = () => ({
    nowISO: new Date().toISOString(),
    expenseCategories: EXPENSE_CATEGORIES.map((c) => c.name),
    incomeCategories: INCOME_CATEGORIES.map((c) => c.name),
    essentialCategories: [...ROUTINE_CATEGORIES],
    vehicles: (vehicles ?? []).map((v) => v.name),
    tasks: (tasks ?? [])
      .filter((t) => !t.is_completed)
      .slice(0, 40)
      .map((t) => ({ id: t.id, name: t.title, due: t.due_date ?? undefined })),
    people: (people ?? []).slice(0, 40).map((p) => p.name),
    essentials: (essentials ?? []).slice(0, 40).map((e) => e.name),
    fixedExpenses: (fixedList ?? []).map((f) => f.name),
    screens: NAV_ROUTES.map(([k]) => k),
  })

  const resetFlow = () => {
    setIntentId(null)
    setFields({})
    setMissing([])
    setCandidates([])
    setEditingPreview(false)
    setDoneText(null)
    setDoneView(null)
    setUndoFn(null)
  }

  const finishWith = (text: string, view?: string, viewLabel?: string, undo?: () => Promise<void>, isAnswer = false) => {
    setDoneIsAnswer(isAnswer)
    setDoneText(text)
    setDoneView(view ?? null)
    setDoneLabel(viewLabel ?? null)
    setUndoFn(() => undo ?? null)
    setCandidates([])
    pushMsg('bot', text)
    scrollBottom()
  }

  const findTasks = (target: string, taskId?: string): Task[] => {
    const list = tasks ?? []
    if (taskId) {
      const byId = list.filter((t) => t.id === taskId)
      if (byId.length) return byId
    }
    const q = target.trim().toLowerCase()
    if (!q) return []
    const exact = list.filter((t) => t.title.toLowerCase() === q)
    if (exact.length) return exact
    return list.filter((t) => t.title.toLowerCase().includes(q))
  }

  const pickTask = async (task: Task) => {
    setCandidates([])
    await execute(intentId ?? '', { ...fields, targetName: task.title, taskId: task.id }, [task])
  }

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim()
    if (!text || parse.isPending) return
    setInput('')
    pushMsg('user', text)
    resetFlow()
    try {
      const result = await parse.mutateAsync({ transcript: text, context: buildContext() })
      const intent = result.intent
      if (intent === 'unknown' || !INTENTS[intent]) {
        pushMsg('bot', 'I could not tell what you mean. Try “Add a task to call the bank tomorrow at 10am” or “Log an expense of 300 rupees for lunch”.')
        scrollBottom()
        return
      }
      setIntentId(intent)
      setFields(result.fields ?? {})
      setMissing(result.missingFields ?? [])
      setEditingPreview(false)

      if (intent === 'nav.open') {
        const target = str(result.fields, 'target').toLowerCase()
        // Longest key first so "daily report" beats "report" (and
        // "meal planner" beats "meal") on substring matching.
        const hit = [...NAV_ROUTES].sort((a, b) => b[0].length - a[0].length).find(([k]) => target.includes(k))
        if (hit) {
          navigate(hit[1])
          pushMsg('bot', `Opening ${hit[1] === '/' ? 'Home' : hit[1].replace('/', '')} for you.`)
        } else {
          pushMsg('bot', 'I could not find that screen. Try Finance, Wealth, Garage, Tasks, Meals, Sleep, or Notes.')
        }
        setIntentId(null)
        scrollBottom()
        return
      }

      if (intent === 'finance.querySpend') {
        answerSpend(result.fields)
        setIntentId(null)
        scrollBottom()
        return
      }
      if (intent === 'task.queryToday') {
        answerToday()
        setIntentId(null)
        scrollBottom()
        return
      }

      const needed = new Set<string>([...(result.missingFields ?? [])])
      INTENTS[intent].fields.forEach((f) => f.required && needed.add(f.name))
      const stillMissing = INTENTS[intent].fields.filter(
        (f) => needed.has(f.name) && (result.fields[f.name] == null || result.fields[f.name] === ''),
      )
      if (stillMissing.length > 0) {
        pushMsg('bot', `Almost there — I still need: ${stillMissing.map((f) => f.label).join(', ')}. Fill the preview below or tap Edit.`)
      } else {
        pushMsg('bot', 'Here is what I understood — check it, then confirm:')
      }
      scrollBottom()
    } catch (e) {
      const detail = e instanceof Error ? e.message : 'network error'
      pushMsg('bot', `The assistant could not be reached (${detail}). Check your connection and try again.`)
      scrollBottom()
    }
  }

  const answerSpend = (f: Record<string, unknown>) => {
    const period = str(f, 'period') || 'thisMonth'
    const category = str(f, 'category').toLowerCase()
    const now = new Date()
    const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`
    const todayKeyStr = now.toISOString().slice(0, 10)
    const spendTypes = new Set(['expense', 'fuel_purchase', 'vehicle_service'])
    const list = (txns ?? []).filter((t) => {
      if (!spendTypes.has(t.type)) return false
      if (category && t.category.toLowerCase() !== category) return false
      if (period === 'today') return t.date.slice(0, 10) === todayKeyStr
      if (period === 'lastMonth') return t.date.slice(0, 7) === prevKey
      return t.date.slice(0, 7) === monthKey
    })
    const total = list.reduce((s, t) => s + t.amount, 0)
    const label = category
      ? `${category} (${period === 'today' ? 'today' : period === 'lastMonth' ? 'last month' : 'this month'})`
      : period === 'today'
        ? 'today'
        : period === 'lastMonth'
          ? 'last month'
          : 'this month'
    finishWith(
      `You spent ${paiseToRupees(total)} on ${label} across ${list.length} transaction${list.length === 1 ? '' : 's'}.`,
      '/finance/monthly',
      'monthly spend',
      undefined,
      true,
    )
  }

  const answerToday = () => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date()
    end.setHours(23, 59, 59, 999)
    const due = (tasks ?? []).filter(
      (t) => !t.is_completed && t.due_date && new Date(t.due_date) >= start && new Date(t.due_date) <= end,
    )
    const overdue = (tasks ?? []).filter(
      (t) => !t.is_completed && t.due_date && new Date(t.due_date) < start,
    )
    const parts: string[] = []
    if (overdue.length) parts.push(`${overdue.length} overdue: ${overdue.slice(0, 4).map((t) => t.title).join(', ')}`)
    if (due.length) parts.push(`${due.length} due today: ${due.slice(0, 6).map((t) => t.title).join(', ')}`)
    finishWith(
      parts.length ? parts.join('. ') + '.' : 'Nothing is due today — the day is yours.',
      '/tasks',
      'tasks',
      undefined,
      true,
    )
  }

  const resolveOneTask = (f: Record<string, unknown>): Task | null => {
    const matches = findTasks(str(f, 'targetName'), str(f, 'taskId') || undefined)
    if (matches.length === 0) return null
    if (matches.length === 1) return matches[0]
    setCandidates(matches)
    pushMsg('bot', 'Which one did you mean?')
    return null
  }

  const execute = async (intent: string, f: Record<string, unknown>, presetTask?: Task[]) => {
    setBusy(true)
    try {
      switch (intent) {
        case 'task.add': {
          const created = await createTask.mutateAsync({
            title: str(f, 'title'),
            description: str(f, 'description') || undefined,
            priority: (str(f, 'priority') || 'medium') as Task['priority'],
            dueDate: str(f, 'dueDateTime'),
            subtasks: [],
            recurrence: str(f, 'recurrence') || 'none',
          })
          const id = (created as { id?: string } | undefined)?.id
          finishWith(`Task “${str(f, 'title')}” added.`, '/tasks', 'Open tasks', id ? async () => { await deleteTask.mutateAsync(id) } : undefined)
          break
        }
        case 'task.complete': {
          const task = presetTask?.[0] ?? resolveOneTask(f)
          if (!task) break
          if (!task.is_completed) await toggleTask.mutateAsync(task)
          const original = task
          finishWith(`“${task.title}” marked complete.`, '/tasks', 'Open tasks', async () => { await toggleTask.mutateAsync(original) })
          break
        }
        case 'task.delete': {
          const task = presetTask?.[0] ?? resolveOneTask(f)
          if (!task) break
          const original = task
          await deleteTask.mutateAsync(task.id)
          finishWith(`“${task.title}” deleted.`, '/tasks', 'Open tasks', async () => {
            await updateTask.mutateAsync({
              id: original.id,
              title: original.title,
              description: original.description ?? undefined,
              priority: original.priority,
              dueDate: original.due_date ?? new Date().toISOString(),
              subtasks: original.subtasks ?? [],
              recurrence: original.recurrence ?? 'none',
            })
          })
          break
        }
        case 'task.reschedule':
        case 'task.update': {
          const task = presetTask?.[0] ?? resolveOneTask(f)
          if (!task) break
          const original = task
          await updateTask.mutateAsync({
            id: task.id,
            title: str(f, 'title') || task.title,
            description: str(f, 'description') || task.description || undefined,
            priority: (str(f, 'priority') || task.priority) as Task['priority'],
            dueDate: str(f, 'dueDateTime') || task.due_date || new Date().toISOString(),
            subtasks: task.subtasks ?? [],
            recurrence: str(f, 'recurrence') || task.recurrence || 'none',
          })
          finishWith(`“${task.title}” updated.`, '/tasks', 'Open tasks', async () => {
            await updateTask.mutateAsync({
              id: original.id,
              title: original.title,
              description: original.description ?? undefined,
              priority: original.priority,
              dueDate: original.due_date ?? new Date().toISOString(),
              subtasks: original.subtasks ?? [],
              recurrence: original.recurrence ?? 'none',
            })
          })
          break
        }
        case 'finance.addExpense':
        case 'finance.addIncome': {
          const isIncome = intent === 'finance.addIncome'
          const created = await createTxn.mutateAsync({
            row: {
              type: isIncome ? 'income' : 'expense',
              amount: rupeesToPaise(f.amountRupees),
              currency: 'INR',
              category: str(f, 'category') || (isIncome ? 'Others' : 'Others'),
              date: str(f, 'dateISO') ? `${str(f, 'dateISO')}T12:00:00+05:30` : new Date().toISOString(),
              payment_mode: str(f, 'paymentMode') || (isIncome ? 'bank' : 'upi'),
              notes: str(f, 'note') || str(f, 'name') || null,
              source: 'manual',
            },
          })
          const id = (created as { id?: string } | undefined)?.id
          finishWith(
            `${isIncome ? 'Income' : 'Expense'} of ${paiseToRupees(rupeesToPaise(f.amountRupees))} logged${str(f, 'name') ? ` for ${str(f, 'name')}` : ''}.`,
            '/finance/transactions',
            'Open transactions',
            id
              ? async () => {
                  await supabase.from('transactions').delete().eq('id', id)
                }
              : undefined,
          )
          break
        }
        case 'finance.addLent': {
          await createRecv.mutateAsync({
            row: {
              person_name: str(f, 'personName'),
              amount: rupeesToPaise(f.amountRupees),
              type: (str(f, 'type') === 'borrowed' ? 'borrowed' : 'lent') as 'lent' | 'borrowed',
              due_date: str(f, 'dueDate') || new Date().toISOString(),
              note: str(f, 'note') || null,
              status: 'pending',
            },
          })
          finishWith(
            `${str(f, 'type') === 'borrowed' ? 'Borrowed' : 'Lent'} ${paiseToRupees(rupeesToPaise(f.amountRupees))} ${str(f, 'type') === 'borrowed' ? 'from' : 'to'} ${str(f, 'personName')}.`,
            '/finance/lent',
            'Open lent & borrowed',
          )
          break
        }
        case 'finance.markFixedPaid': {
          const target = str(f, 'targetName').toLowerCase()
          const match = (fixedList ?? []).find((x) => x.name.toLowerCase().includes(target) && target.length > 0)
          if (!match) {
            toast.error('Which bill? I could not find a fixed expense with that name.')
            break
          }
          const prev = match.last_paid_month
          await updateFixed.mutateAsync({ id: match.id, row: { last_paid_month: istMonthKey() } })
          finishWith(`“${match.name}” marked paid for this month.`, '/finance/fixed', 'Open fixed expenses', async () => {
            await updateFixed.mutateAsync({ id: match.id, row: { last_paid_month: prev } })
          })
          break
        }
        case 'garage.addFuel': {
          const amount = rupeesToPaise(f.amountRupees)
          let liters = num(f, 'liters')
          if (!liters) {
            const last = (fills ?? []).find((x) => x.vehicle.toLowerCase() === str(f, 'vehicleName').toLowerCase())
            const ppl = last && last.liters > 0 ? last.amount / last.liters / 100 : 0
            if (ppl > 0) liters = Math.round((amount / 100 / ppl) * 100) / 100
          }
          if (!liters) {
            toast.error('Liters needed — edit the preview and add how many liters.')
            setEditingPreview(true)
            break
          }
          const lastOdo = (fills ?? []).find((x) => x.vehicle.toLowerCase() === str(f, 'vehicleName').toLowerCase())?.odometer ?? 0
          await upsertFuel.mutateAsync({
            row: {
              vehicle: str(f, 'vehicleName'),
              date: str(f, 'dateISO') ? `${str(f, 'dateISO')}T12:00:00+05:30` : new Date().toISOString(),
              amount,
              liters,
              price_per_liter: Math.round(amount / liters),
              odometer: num(f, 'odometer') || lastOdo,
              station: str(f, 'station') || null,
            },
          })
          finishWith(
            `Fuel fill logged for ${str(f, 'vehicleName')} — ${liters} L for ${paiseToRupees(amount)}.`,
            '/garage/fuel',
            'Open fuel fills',
          )
          break
        }
        case 'garage.addService': {
          await upsertMaint.mutateAsync({
            row: {
              vehicle: str(f, 'vehicleName'),
              service_type: str(f, 'serviceType'),
              date: str(f, 'dateISO') ? `${str(f, 'dateISO')}T12:00:00+05:30` : new Date().toISOString(),
              amount: rupeesToPaise(f.amountRupees),
              odometer: num(f, 'odometer') || null,
              notes: str(f, 'notes') || null,
            },
          })
          finishWith(`“${str(f, 'serviceType')}” service logged for ${str(f, 'vehicleName')}.`, '/garage/maintenance', 'Open maintenance')
          break
        }
        case 'meal.log': {
          const analysis = await analyzeMeal.mutateAsync({ text: str(f, 'name') }).catch(() => null)
          const items =
            analysis?.items?.length
              ? analysis.items
              : [{ name: str(f, 'name'), quantity: '1 serving', calories: 0, protein: 0, carbs: 0, fat: 0 }]
          await upsertMeal.mutateAsync({
            row: {
              date: str(f, 'dateISO') || new Date().toISOString().slice(0, 10),
              meal_type: (str(f, 'mealType') || 'snack') as 'breakfast' | 'lunch' | 'snack' | 'dinner',
              items,
              notes: 'Logged via Assistant',
            },
          })
          finishWith(`Meal logged: ${str(f, 'name')}.`, '/meals', 'Open meals')
          break
        }
        case 'meal.logWeight': {
          await upsertWeight.mutateAsync({
            row: {
              date: str(f, 'dateISO') || new Date().toISOString().slice(0, 10),
              weight_kg: num(f, 'weightKg'),
            },
          })
          finishWith(`Weight ${num(f, 'weightKg')} kg logged.`, '/meals/weight', 'Open weight tracker')
          break
        }
        case 'habit.checkin': {
          const wanted = str(f, 'habitName').toLowerCase()
          const habit = HABITS.find(
            (h) => h.key === wanted || h.label.toLowerCase() === wanted || h.label.toLowerCase().includes(wanted),
          )
          if (!habit) {
            toast.error('Which habit? Pick one in the preview.')
            setEditingPreview(true)
            break
          }
          const today = todayKey()
          const existing = (habitLogs ?? []).find((l) => l.log_date === today)
          const ticked = new Set(existing ? parseHabits(existing.habits) : [])
          ticked.add(habit.key)
          await upsertHabit.mutateAsync({
            row: { log_date: today, habits: JSON.stringify([...ticked]) },
          })
          finishWith(`“${habit.label}” ticked for today.`, '/habits', 'Open habits')
          break
        }
        case 'personal.addBuy': {
          await upsertBuy.mutateAsync({
            row: {
              name: str(f, 'name'),
              price: rupeesToPaise(f.priceRupees),
              item_date: str(f, 'dateISO') || null,
              link: str(f, 'link') || null,
              notes: str(f, 'notes') || null,
              completed: false,
            },
          })
          finishWith(`“${str(f, 'name')}” added to your Buy List.`, '/more/buy-list', 'Open Buy List')
          break
        }
        case 'personal.addGrocery': {
          await upsertGrocery.mutateAsync({
            row: {
              name: str(f, 'name'),
              quantity: str(f, 'quantity'),
              price: rupeesToPaise(f.priceRupees),
              item_date: str(f, 'dateISO') || null,
              link: str(f, 'link') || null,
              notes: str(f, 'notes') || null,
              completed: false,
            },
          })
          finishWith(`“${str(f, 'name')}” added to your Grocery List.`, '/more/grocery-list', 'Open Grocery List')
          break
        }
        case 'personal.addEssential': {
          await upsertEssential.mutateAsync({
            row: {
              name: str(f, 'name'),
              category: str(f, 'category') || 'Personal Care',
              brand: str(f, 'brand'),
              price: rupeesToPaise(f.priceRupees),
              link: str(f, 'link') || null,
              reminder_date: str(f, 'reminderDate') || null,
              reminder_time: str(f, 'reminderTime') || '09:00',
              repeat_days: num(f, 'repeatDays'),
              notes: str(f, 'notes') || null,
              status: 'Using',
            },
          })
          finishWith(`“${str(f, 'name')}” added to Routine Essentials.`, '/more/essentials', 'Open essentials')
          break
        }
        case 'personal.addNote': {
          await upsertNote.mutateAsync({
            row: {
              title: str(f, 'title') || 'Note',
              content: str(f, 'content'),
              folder: 'Notes',
              pinned: false,
            },
          })
          finishWith('Note saved.', '/more/notes', 'Open notes')
          break
        }
        case 'personal.addGoal': {
          await upsertGoal.mutateAsync({ row: { title: str(f, 'name'), is_completed: false } })
          finishWith(`2026 goal “${str(f, 'name')}” added.`, '/more/goals', 'Open goals')
          break
        }
        case 'people.add': {
          const cadence = str(f, 'cadence') || 'monthly'
          await upsertPerson.mutateAsync({
            row: {
              name: str(f, 'name'),
              cadence,
              interval_days: cadence === 'custom' ? num(f, 'intervalDays') || 30 : null,
              notes: str(f, 'notes') || null,
              next_due_at: nextDueAfter(cadence, num(f, 'intervalDays') || null),
            },
          })
          finishWith(`“${str(f, 'name')}” added to People.`, '/more/people', 'Open people')
          break
        }
        case 'people.markContacted': {
          const target = str(f, 'targetName').toLowerCase()
          const person = (people ?? []).find((p) => p.name.toLowerCase().includes(target) && target.length > 0)
          if (!person) {
            toast.error('Which person? I could not find that name.')
            break
          }
          await upsertPerson.mutateAsync({
            id: person.id,
            row: {
              last_contacted_at: new Date().toISOString(),
              next_due_at: nextDueAfter(person.cadence, person.interval_days),
            },
          })
          finishWith(`Marked ${person.name} contacted — next hello in one cadence.`, '/more/people', 'Open people')
          break
        }
        case 'career.addEvent': {
          await upsertCareer.mutateAsync({
            row: {
              name: str(f, 'name'),
              date: str(f, 'dateISO') ? `${str(f, 'dateISO')}T12:00:00+05:30` : new Date().toISOString(),
              type: (str(f, 'type') || 'up') as 'up' | 'down' | 'balance',
              notes: str(f, 'notes') || null,
            },
          })
          finishWith(`Career event “${str(f, 'name')}” added.`, '/career', 'Open career')
          break
        }
        case 'medication.add': {
          const times = str(f, 'timesText')
            .split(',')
            .map((t) => t.trim())
            .filter((t) => /^\d{1,2}:\d{2}$/.test(t))
          const { error } = await supabase.from('medications').insert({
            user_id: userId,
            name: str(f, 'name'),
            dosage: str(f, 'dosage') || null,
            times,
            active: true,
          })
          if (error) throw error
          finishWith(`“${str(f, 'name')}” added — reminders will fire on your phone.`, '/more/medications', 'Open medications')
          break
        }
        default:
          toast.error('Unsupported action')
          break
      }
    } catch {
      toast.error('Could not complete that — please try again.')
    } finally {
      setBusy(false)
    }
  }

  const confirmPreview = () => {
    if (!intentId || !def) return
    const needed = new Set<string>(missing)
    def.fields.forEach((f) => f.required && needed.add(f.name))
    const empty = def.fields.filter((f) => needed.has(f.name) && (fields[f.name] == null || fields[f.name] === ''))
    if (empty.length) {
      toast.error(`Still needed: ${empty.map((f) => f.label).join(', ')}`)
      setEditingPreview(true)
      return
    }
    void execute(intentId, fields)
  }

  const handleUndo = async () => {
    if (!undoFn) return
    try {
      await undoFn()
      toast.success('Undone')
      setDoneText(null)
      setUndoFn(null)
      setIntentId(null)
      setFields({})
    } catch {
      toast.error('Undo failed')
    }
  }

  const toggleVoice = () => {
    const w = window as unknown as Record<string, unknown>
    const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => {
      lang: string
      interimResults: boolean
      continuous: boolean
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
      onend: (() => void) | null
      start: () => void
      stop: () => void
    }) | undefined
    if (!Ctor) {
      toast.error('Voice is not supported in this browser — type instead.')
      return
    }
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const rec = new Ctor()
    rec.lang = 'en-IN'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (e) => {
      const transcript = Array.from(e.results)
        .map((r) => r[0]?.transcript ?? '')
        .join('')
      if (transcript) setInput(transcript)
    }
    rec.onend = () => {
      setListening(false)
      setInput((current) => {
        if (current.trim()) void send(current.trim())
        return ''
      })
    }
    recognitionRef.current = rec
    setListening(true)
    rec.start()
  }

  const setField = (name: string, value: unknown) => setFields((f) => ({ ...f, [name]: value }))

  /** datetime-local inputs need "YYYY-MM-DDTHH:mm" — trim ISO offsets to wall time. */
  const toInputValue = (spec: FieldSpec, value: unknown): string => {
    const s = String(value ?? '')
    if (spec.type === 'datetime' && s.includes('T')) return s.slice(0, 16)
    if (spec.type === 'date' && s.includes('T')) return s.slice(0, 10)
    return s
  }

  const displayValue = (spec: FieldSpec, value: unknown): string => {
    if (value == null || value === '') return '—'
    if (spec.type === 'money') return paiseToRupees(rupeesToPaise(value))
    if (spec.type === 'datetime') {
      const d = new Date(String(value))
      return Number.isNaN(d.getTime())
        ? String(value)
        : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    }
    if (spec.type === 'date') return formatDateSafe(String(value))
    return String(value)
  }

  const formatDateSafe = (iso: string) => {
    const d = new Date(iso.includes('T') ? iso : `${iso}T12:00:00`)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  }

  const isAnswer = doneText !== null && doneIsAnswer

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <p className="eyebrow text-[#9B8CFF]">AI Assistant</p>
        <h1 className="mt-1 text-[28px] font-medium tracking-tight text-[#F2F2F4]">Say or type. I’ll set it up for you.</h1>
        <p className="mt-1 text-sm text-[#8E8E96]">
          Tasks, expenses, fuel, meals, lists, people, medicines, habits — confirm before anything is saved.
        </p>
      </div>

      {/* Orb empty state */}
      {messages.length === 0 && !intentId && !doneText && (
        <div className="flex flex-col items-center pt-2 text-center">
          <motion.button
            onClick={toggleVoice}
            aria-label={listening ? 'Stop listening' : 'Tap to speak'}
            className="relative flex h-28 w-28 items-center justify-center rounded-full border border-line-soft"
            whileTap={{ scale: 0.96 }}
            transition={{ duration: 0.14 }}
          >
            <span className="flex h-[88px] w-[88px] items-center justify-center rounded-full border border-line-soft">
              <span
                className={cn(
                  'flex h-16 w-16 items-center justify-center rounded-full border',
                  listening
                    ? 'border-[#FF4D66]/60 bg-[#FF4D66]/20 text-[#FF4D66]'
                    : 'border-[#9B8CFF]/50 bg-[#9B8CFF]/15 text-[#9B8CFF]',
                )}
              >
                {listening ? <Square className="h-6 w-6" /> : <Mic className="h-7 w-7" />}
              </span>
            </span>
          </motion.button>
          <h2 className="mt-5 text-[22px] font-medium text-[#F2F2F4]">What should I do for you?</h2>
          <p className="mt-1 text-sm text-[#8E8E96]">{listening ? 'Listening… speak now.' : 'Tap the mic and say it, or pick one below.'}</p>

          <div className="mt-6 w-full overflow-hidden rounded-card border border-line-soft bg-card">
            {SUGGESTIONS.map((s, i) => (
              <button
                key={s.text}
                onClick={() => void send(s.text)}
                className={cn(
                  'flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm text-[#F2F2F4] transition-colors hover:bg-raised',
                  i > 0 && 'border-t border-line-soft',
                )}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-tile"
                  style={{ backgroundColor: `${s.color}1F`, color: s.color }}
                >
                  <s.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1 truncate">{s.text}</span>
                <ArrowUp className="h-4 w-4 -rotate-45 shrink-0 text-[#6E6E76]" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Transcript */}
      <div ref={scrollRef} className="max-h-[46vh] space-y-2.5 overflow-y-auto pr-1">
        {messages.map((m) => (
          <div key={m.id} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] rounded-row px-4 py-2.5 text-sm leading-relaxed',
                m.role === 'user'
                  ? 'rounded-br-md bg-[#9B8CFF]/25 text-[#F2F2F4]'
                  : 'rounded-bl-md bg-card text-[#F2F2F4] border border-line-soft',
              )}
            >
              {m.text}
            </div>
          </div>
        ))}
        {parse.isPending && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-row rounded-bl-md border border-line-soft bg-card px-4 py-3 text-sm text-[#8E8E96]">
              <Sparkles className="h-4 w-4 animate-pulse text-[#9B8CFF]" /> Understanding…
            </div>
          </div>
        )}
      </div>

      {/* CHECK AND CONFIRM preview */}
      {def && intentId && !doneText && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-card border border-line-soft bg-card p-5"
        >
          <p className="eyebrow text-[#9B8CFF]">Check and confirm</p>
          <div className="mt-3 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-tile bg-[#9B8CFF]/15 text-[#9B8CFF]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-medium text-[#F2F2F4]">
                {str(fields, 'title') || str(fields, 'name') || str(fields, 'targetName') || def.label}
              </p>
              <p className="text-xs text-[#8E8E96]">{def.label}</p>
            </div>
          </div>

          <div className="mt-4">
            {def.fields.map((spec) => {
              if (!editingPreview) {
                const isMissing = missing.includes(spec.name) || (spec.required && !fields[spec.name])
                return (
                  <div key={spec.name} className="flex items-center gap-2.5 border-t border-line-soft py-2.5 text-sm">
                    {spec.type === 'datetime' || spec.type === 'date' ? (
                      <CalendarDays className="h-4 w-4 shrink-0 text-[#FF4D66]" />
                    ) : spec.type === 'money' ? (
                      <IndianRupee className="h-4 w-4 shrink-0 text-[#3EE6B0]" />
                    ) : spec.type === 'time' ? (
                      <Clock className="h-4 w-4 shrink-0 text-[#FFB547]" />
                    ) : (
                      <Check className="h-4 w-4 shrink-0 text-[#8E8E96]" />
                    )}
                    <span className="flex-1 text-[#F2F2F4]">{spec.label}</span>
                    {isMissing ? (
                      <span className="rounded-full bg-[#FFB547]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FFB547]">
                        needed
                      </span>
                    ) : spec.type === 'select' && fields[spec.name] ? (
                      <span className="rounded-full bg-[#4DA3FF]/15 px-2.5 py-1 text-[11px] font-semibold text-[#4DA3FF]">
                        {displayValue(spec, fields[spec.name])}
                      </span>
                    ) : (
                      <span className="max-w-[55%] truncate font-medium text-[#8E8E96]">
                        {displayValue(spec, fields[spec.name])}
                      </span>
                    )}
                  </div>
                )
              }
              return (
                <div key={spec.name} className="py-2">
                  {spec.type === 'select' ? (
                    <Field.Select
                      label={`${spec.label}${spec.required ? ' *' : ''}`}
                      value={String(fields[spec.name] ?? '')}
                      onChange={(e) => setField(spec.name, e.target.value)}
                      options={[{ value: '', label: '—' }, ...(spec.options ?? [])]}
                    />
                  ) : spec.type === 'textarea' ? (
                    <Field.Textarea
                      label={`${spec.label}${spec.required ? ' *' : ''}`}
                      value={String(fields[spec.name] ?? '')}
                      onChange={(e) => setField(spec.name, e.target.value)}
                      placeholder={spec.placeholder}
                    />
                  ) : (
                    <Field.Input
                      label={`${spec.label}${spec.required ? ' *' : ''}`}
                      type={
                        spec.type === 'money' || spec.type === 'number'
                          ? 'number'
                          : spec.type === 'datetime'
                            ? 'datetime-local'
                            : spec.type
                      }
                      value={toInputValue(spec, fields[spec.name])}
                      onChange={(e) => setField(spec.name, e.target.value)}
                      placeholder={spec.placeholder}
                      inputMode={spec.type === 'money' || spec.type === 'number' ? 'decimal' : undefined}
                    />
                  )}
                </div>
              )
            })}
          </div>

          {candidates.length > 0 && (
            <div className="mt-3 rounded-2xl bg-raised p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#8E8E96]">Which one did you mean?</p>
              <div className="space-y-1.5">
                {candidates.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => void pickTask(c)}
                    className="block w-full truncate rounded-xl bg-card px-3 py-2 text-left text-sm text-[#F2F2F4] transition-colors hover:border-checkbox border border-line-soft"
                  >
                    {c.title}
                    {c.due_date ? <span className="text-[#6E6E76]"> · {formatDateSafe(c.due_date)}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={confirmPreview} loading={busy} disabled={candidates.length > 0} className="flex-1 sm:flex-none sm:px-6">
              {def.label}
            </Button>
            {!editingPreview ? (
              <Button variant="secondary" onClick={() => setEditingPreview(true)}>Edit</Button>
            ) : (
              <Button variant="secondary" onClick={() => setEditingPreview(false)}>Review</Button>
            )}
            <button onClick={resetFlow} className="ml-auto inline-flex items-center gap-1 px-2 py-2 text-sm font-medium text-[#8E8E96] transition-colors hover:text-[#F2F2F4]">
              <X className="h-4 w-4" /> Cancel
            </button>
          </div>
        </motion.div>
      )}

      {/* Done / ANSWER card */}
      {doneText && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="rounded-card border border-line-soft bg-card p-5"
        >
          {isAnswer ? (
            <p className="eyebrow text-[#9B8CFF]">Answer</p>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-tile bg-[#3EE6B0]/15 text-[#3EE6B0]">
                <Check className="h-5 w-5" strokeWidth={2.5} />
              </span>
              <p className="text-base font-medium text-[#F2F2F4]">Done</p>
            </div>
          )}
          <p className={cn('mt-3 text-[15px] leading-relaxed text-[#F2F2F4]')}>{doneText}</p>
          {doneView && (
            <Link to={doneView} className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#9B8CFF] hover:text-[#F2F2F4]">
              {doneLabel?.startsWith('Open') ? doneLabel : `Open ${doneLabel ?? 'it'}`} <ChevronRight className="h-4 w-4" />
            </Link>
          )}
          <div className="mt-4 flex items-center gap-2">
            {undoFn && (
              <Button variant="secondary" onClick={() => void handleUndo()}>Undo</Button>
            )}
            <Button onClick={resetFlow}>Done</Button>
          </div>
        </motion.div>
      )}

      {/* Composer */}
      <div className="sticky bottom-24 flex items-center gap-2 lg:bottom-6">
        <div className="flex flex-1 items-center gap-1 rounded-full border border-line-soft bg-card p-1.5 pl-2">
          <button
            onClick={toggleVoice}
            aria-label={listening ? 'Stop listening' : 'Speak'}
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors',
              listening ? 'bg-[#FF4D66] text-white' : 'bg-[#3EE6B0]/12 text-[#3EE6B0] hover:bg-[#3EE6B0]/20',
            )}
          >
            {listening ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void send()
            }}
            placeholder={listening ? 'Listening…' : 'Ask me to add a task, log an expense'}
            className="min-w-0 flex-1 bg-transparent px-2 text-sm text-[#F2F2F4] outline-none placeholder:text-[#55555C]"
          />
          <button
            onClick={() => void send()}
            disabled={!input.trim() || parse.isPending}
            aria-label="Send"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#9B8CFF] text-[#0A0A0C] transition-all hover:brightness-110 disabled:opacity-40"
          >
            <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] text-[#55555C]">
        The assistant only reads your words and capped name lists — nothing is saved until you confirm.
      </p>
    </div>
  )
}
