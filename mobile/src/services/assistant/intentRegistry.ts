/**
 * intentRegistry — every assistant action, mapped to the app's existing
 * store actions. The registry is the single source of truth for:
 *   - which fields each intent needs (validation + clarification UI),
 *   - how fields execute (always through stores → offline sync queue,
 *     reminders and the transactions spine come for free),
 *   - undo for creates (delete the row we just made).
 */
import { useTasksStore, type Task } from '../../modules/tasks/store';
import { useFinanceStore } from '../../modules/finance/store';
import { useGarageStore } from '../../modules/garage/store';
import { useMealStore } from '../../modules/meals/store';
import { useWeightStore } from '../../modules/meals/weightStore';
import { usePersonalStore } from '../../modules/personal/store';
import { usePeopleStore } from '../../modules/people/store';
import { useCareerStore } from '../../modules/career/store';
import { useMedicationsStore, parseDoseTimes } from '../../modules/medications/store';
import { useHabitStore } from '../../modules/habits/store';
import { effectiveHabits, istDayKey } from '../../modules/habits/habits';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, autoDetectCategory } from '../../shared/categoryMap';
import { ROUTINE_CATEGORIES, toLocalISODate } from '../../modules/personal/routineUtils';
import type { ActionDef, ExecContext, ExecResult } from './assistantTypes';

export const NAV_TARGETS = [
  'MainHome',
  'FinanceHome',
  'MonthlySpend',
  'FixedExpenses',
  'CreditCards',
  'BankAccounts',
  'LentBorrowed',
  'GarageDashboard',
  'AllMaintenance',
  'TasksDashboard',
  'InvestmentsDashboard',
  'BuyList',
  'GroceryList',
  'RoutineEssentials',
  'PersonalNotes',
  'Offers',
  'PillReminder',
  'People',
  'CareerTracker',
  'MealLogger',
  'SleepTracker',
  'HabitTracker',
  'WeeklyDiary',
] as const;

function rebuildReminders() {
  try {
    const svc = require('../notificationService');
    svc.scheduleAllReminders(true).catch(() => {});
  } catch (e) {
    /* reminders are best-effort */
    __DEV__ && console.warn('[intentRegistry] suppressed error', e);
  }
}

function todayISO(): string {
  return toLocalISODate(new Date());
}

function dateISOToISO(dateISO: string): string {
  return new Date(dateISO + 'T12:00:00').toISOString();
}

function inDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
}

function fmtRupees(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN')}`;
}

/** Fuzzy entity resolution: exact > prefix > substring. >1 top hit = ambiguous. */
function resolveByName<T extends { id: string }>(
  items: T[],
  targetId: string | undefined,
  targetName: string | undefined,
  labelOf: (t: T) => string,
): { found?: T; ambiguous?: T[]; none?: boolean } {
  if (targetId) {
    const byId = items.find((i) => i.id === targetId);
    if (byId) return { found: byId };
  }
  const q = (targetName || '').trim().toLowerCase();
  if (!q) return { none: true };
  const scored = items
    .map((item) => {
      const name = labelOf(item).toLowerCase();
      let score = 0;
      if (name === q) score = 100;
      else if (name.startsWith(q) || q.startsWith(name)) score = 50;
      else if (name.includes(q) || q.includes(name)) score = 25;
      return { item, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return { none: true };
  const top = scored[0].score;
  const tied = scored.filter((s) => s.score === top).map((s) => s.item);
  if (tied.length > 1) return { ambiguous: tied };
  return { found: tied[0] };
}

type Resolved<T extends { id: string }> = { found?: T; ambiguous?: T[]; none?: boolean };

function ambiguousResult<T extends { id: string }>(
  resolved: Resolved<T>,
  idField: string,
  labelOf: (t: T) => string,
  notFoundMessage: string,
): ExecResult | null {
  if (resolved.found) return null;
  if (resolved.ambiguous?.length) {
    return {
      status: 'ambiguous',
      idField,
      candidates: resolved. ambiguous.map((c) => ({ id: c.id, label: labelOf(c) })),
    };
  }
  return { status: 'error', message: notFoundMessage };
}

function newIdFromDiff<T extends { id: string }>(before: Set<string>, items: T[]): string | undefined {
  return items.find((i) => !before.has(i.id))?.id;
}

function idsOf<T extends { id: string }>(items: T[]): Set<string> {
  return new Set(items.map((i) => i.id));
}

const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
const RECURRENCE = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];

// ── Tasks ────────────────────────────────────────────────────────────────

function resolveTask(f: Record<string, any>, openOnly = false) {
  const all = useTasksStore.getState().tasks;
  const pool = openOnly ? all.filter((t) => !t.completed) : all;
  return resolveByName(pool, f.taskId, f.targetName, (t) => t.name);
}

function taskLabel(t: Task): string {
  const due = new Date(t.dueDate);
  return Number.isNaN(due.getTime())
    ? t.name
    : `${t.name} · ${due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

const taskAdd: ActionDef = {
  id: 'task.add',
  label: 'Add task',
  hint: 'Add/create a task or reminder for the user.',
  fields: [
    { name: 'title', label: 'Task', type: 'text', required: true, placeholder: 'e.g. Wash clothes' },
    { name: 'dueDateTime', label: 'Date & time', type: 'datetime', required: true },
    { name: 'description', label: 'Details', type: 'text', required: false },
    { name: 'priority', label: 'Priority', type: 'enum', required: false, options: PRIORITIES, default: 'medium' },
    { name: 'recurrence', label: 'Repeat', type: 'enum', required: false, options: RECURRENCE, default: 'none' },
  ],
  execute(f, ctx) {
    const before = idsOf(useTasksStore.getState().tasks);
    useTasksStore.getState().addTask(
      {
        name: f.title,
        description: f.description || '',
        priority: f.priority || 'medium',
        dueDate: f.dueDateTime,
        subtasks: [],
        recurrence: f.recurrence || 'none',
      },
      ctx.userId,
    );
    rebuildReminders();
    const newId = newIdFromDiff(before, useTasksStore.getState().tasks);
    const when = new Date(f.dueDateTime).toLocaleString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return {
      status: 'done',
      summary: `Task added: “${f.title}” — ${when}.`,
      view: { kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' },
      undo: newId
        ? () => {
            useTasksStore.getState().deleteTask(newId, ctx.userId);
            rebuildReminders();
          }
        : undefined,
    };
  },
};

type TaskResolution =
  | { ok: true; task: Task }
  | { ok: false; result: ExecResult };

function resolveTarget(f: Record<string, any>, notFoundMessage: string, openOnly = false): TaskResolution {
  const resolved = resolveTask(f, openOnly);
  const amb = ambiguousResult(resolved, 'taskId', taskLabel, notFoundMessage);
  if (amb) return { ok: false, result: amb };
  if (!resolved.found) return { ok: false, result: { status: 'error', message: 'Task not found.' } };
  return { ok: true, task: resolved.found };
}

function updateTaskExecute(patchOf: (f: Record<string, any>) => Partial<Task>, verb: string) {
  return (f: Record<string, any>, ctx: ExecContext): ExecResult => {
    const r = resolveTarget(f, `I couldn't find a task matching “${f.targetName || ''}”.`);
    if (!r.ok) return r.result;
    const task = r.task;
    const prev = task;
    const patch = patchOf(f);
    useTasksStore.getState().editTask(
      task.id,
      {
        name: patch.name ?? task.name,
        description: patch.description ?? task.description ?? '',
        priority: patch.priority ?? task.priority,
        dueDate: patch.dueDate ?? task.dueDate,
        subtasks: (patch.subtasks ?? task.subtasks).map((s: any) => (typeof s === 'string' ? s : s.name)),
        recurrence: patch.recurrence ?? task.recurrence,
      },
      ctx.userId,
    );
    rebuildReminders();
    return {
      status: 'done',
      summary: `${verb}: “${patch.name ?? task.name}”.`,
      view: { kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' },
      undo: () => {
        useTasksStore.getState().editTask(
          task.id,
          {
            name: prev.name,
            description: prev.description ?? '',
            priority: prev.priority,
            dueDate: prev.dueDate,
            subtasks: prev.subtasks.map((s) => s.name),
            recurrence: prev.recurrence,
          },
          ctx.userId,
        );
        rebuildReminders();
      },
    };
  };
}

const taskUpdate: ActionDef = {
  id: 'task.update',
  label: 'Update task',
  hint: 'Rename or change details of an existing task.',
  fields: [
    { name: 'targetName', label: 'Task to update', type: 'text', required: false },
    { name: 'title', label: 'New title', type: 'text', required: false },
    { name: 'dueDateTime', label: 'New date & time', type: 'datetime', required: false },
    { name: 'description', label: 'New details', type: 'text', required: false },
    { name: 'priority', label: 'New priority', type: 'enum', required: false, options: PRIORITIES },
    { name: 'recurrence', label: 'Repeat', type: 'enum', required: false, options: RECURRENCE },
  ],
  execute: updateTaskExecute(
    (f) => ({
      ...(f.title ? { name: f.title } : {}),
      ...(f.dueDateTime ? { dueDate: f.dueDateTime } : {}),
      ...(f.description ? { description: f.description } : {}),
      ...(f.priority ? { priority: f.priority } : {}),
      ...(f.recurrence ? { recurrence: f.recurrence } : {}),
    }),
    'Task updated',
  ),
};

const taskReschedule: ActionDef = {
  id: 'task.reschedule',
  label: 'Reschedule task',
  hint: 'Move an existing task to a new date/time.',
  fields: [
    { name: 'targetName', label: 'Task', type: 'text', required: false },
    { name: 'dueDateTime', label: 'New date & time', type: 'datetime', required: true },
  ],
  execute: updateTaskExecute((f) => ({ dueDate: f.dueDateTime }), 'Task rescheduled'),
};

const taskComplete: ActionDef = {
  id: 'task.complete',
  label: 'Complete task',
  hint: 'Mark an existing task as done/completed.',
  fields: [{ name: 'targetName', label: 'Task', type: 'text', required: false }],
  execute(f, ctx) {
    const r = resolveTarget(f, `I couldn't find an open task matching “${f.targetName || ''}”.`, true);
    if (!r.ok) return r.result;
    const task = r.task;
    useTasksStore.getState().toggleTaskCompleted(task.id, ctx.userId);
    return {
      status: 'done',
      summary: `Done: “${task.name}” marked complete.`,
      view: { kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' },
      undo: () => useTasksStore.getState().toggleTaskCompleted(task.id, ctx.userId),
    };
  },
};

const taskDelete: ActionDef = {
  id: 'task.delete',
  label: 'Delete task',
  hint: 'Delete/remove an existing task.',
  fields: [{ name: 'targetName', label: 'Task', type: 'text', required: false }],
  execute(f, ctx) {
    const r = resolveTarget(f, `I couldn't find a task matching “${f.targetName || ''}”.`);
    if (!r.ok) return r.result;
    const task = r.task;
    useTasksStore.getState().deleteTask(task.id, ctx.userId);
    rebuildReminders();
    return {
      status: 'done',
      summary: `Deleted task “${task.name}”.`,
      view: { kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' },
      undo: () =>
        useTasksStore.getState().addTask(
          {
            name: task.name,
            description: task.description || '',
            priority: task.priority,
            dueDate: task.dueDate,
            subtasks: task.subtasks.map((s) => s.name),
            recurrence: task.recurrence,
          },
          ctx.userId,
        ),
    };
  },
};

// ── Finance ──────────────────────────────────────────────────────────────

function defaultPaymentMode(mode: string | undefined, kind: 'expense' | 'income'): string {
  const st = useFinanceStore.getState();
  const effective = mode || (kind === 'expense' ? 'card' : 'upi');
  if (effective === 'cash') return 'cash';
  if (effective === 'upi') {
    return `upi:${st.accounts[0]?.title || 'UPI'}`;
  }
  const card = st.cards.find((c) => c.name.toLowerCase().includes('slice')) || st.cards[0];
  return `card:${card?.name || 'Card'}`;
}

function addTransactionExecute(kind: 'expense' | 'income'): ActionDef['execute'] {
  return (f, ctx) => {
    const st = useFinanceStore.getState();
    const category =
      f.category ||
      (f.name ? autoDetectCategory(String(f.name), kind) : undefined) ||
      (kind === 'expense' ? EXPENSE_CATEGORIES[0].name : INCOME_CATEGORIES[0].name);
    const notes =
      [f.name, f.note].filter(Boolean).join(' — ') || category;
    const dateISO = f.dateISO ? dateISOToISO(f.dateISO) : new Date().toISOString();
    const id = st.addTransaction(
      {
        type: kind,
        amount: Math.round(Number(f.amountRupees) * 100),
        currency: 'INR',
        category,
        notes,
        source: 'manual',
        date: dateISO,
        paymentMode: defaultPaymentMode(f.paymentMode, kind),
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `${kind === 'expense' ? 'Expense' : 'Income'} added: ${fmtRupees(Math.round(Number(f.amountRupees) * 100))} · ${category}${f.name ? ` · “${f.name}”` : ''}.`,
      view: { kind: 'finance', target: kind === 'expense' ? 'MonthlySpend' : 'FinanceHome' },
      undo: () => useFinanceStore.getState().deleteTransaction(id, ctx.userId),
    };
  };
}

const PAYMENT_MODES = ['upi', 'card', 'cash'];

const financeAddExpense: ActionDef = {
  id: 'finance.addExpense',
  label: 'Add expense',
  hint: 'Log money spent (shopping, food, fuel, bills…).',
  fields: [
    { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
    { name: 'name', label: 'What for', type: 'text', required: false, placeholder: 'e.g. Grocery at DMart' },
    {
      name: 'category',
      label: 'Category',
      type: 'enum',
      required: false,
      options: EXPENSE_CATEGORIES.map((c) => c.name),
    },
    { name: 'paymentMode', label: 'Paid via', type: 'enum', required: false, options: PAYMENT_MODES, default: 'card' },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
    { name: 'note', label: 'Note', type: 'text', required: false },
  ],
  execute: addTransactionExecute('expense'),
};

const financeAddIncome: ActionDef = {
  id: 'finance.addIncome',
  label: 'Add income',
  hint: 'Log money received (salary, refund, interest…).',
  fields: [
    { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
    { name: 'name', label: 'Source', type: 'text', required: false, placeholder: 'e.g. Salary' },
    {
      name: 'category',
      label: 'Category',
      type: 'enum',
      required: false,
      options: INCOME_CATEGORIES.map((c) => c.name),
    },
    { name: 'paymentMode', label: 'Received via', type: 'enum', required: false, options: PAYMENT_MODES, default: 'upi' },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
    { name: 'note', label: 'Note', type: 'text', required: false },
  ],
  execute: addTransactionExecute('income'),
};

const financeAddLent: ActionDef = {
  id: 'finance.addLent',
  label: 'Add lent / borrowed',
  hint: 'Record money lent to or borrowed from a person.',
  fields: [
    { name: 'personName', label: 'Person', type: 'text', required: true },
    { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
    { name: 'type', label: 'Type', type: 'enum', required: true, options: ['lent', 'borrowed'] },
    { name: 'dueDate', label: 'Due date', type: 'date', required: false },
    { name: 'note', label: 'Note', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const before = idsOf(useFinanceStore.getState().receivables);
    useFinanceStore.getState().addReceivable(
      {
        personName: f.personName,
        amount: Math.round(Number(f.amountRupees) * 100),
        paidAmount: 0,
        dueDate: f.dueDate ? dateISOToISO(f.dueDate) : dateISOToISO(inDaysISO(7)),
        note: f.note || undefined,
        type: f.type,
        status: 'pending',
      },
      ctx.userId,
    );
    rebuildReminders();
    const newId = newIdFromDiff(before, useFinanceStore.getState().receivables);
    return {
      status: 'done',
      summary: `${f.type === 'lent' ? 'Lent' : 'Borrowed'} ${fmtRupees(Math.round(Number(f.amountRupees) * 100))} ${f.type === 'lent' ? 'to' : 'from'} ${f.personName}.`,
      view: { kind: 'finance', target: 'LentBorrowed' },
      undo: newId
        ? () => {
            useFinanceStore.getState().deleteReceivable(newId, ctx.userId);
            rebuildReminders();
          }
        : undefined,
    };
  },
};

const financeMarkFixedPaid: ActionDef = {
  id: 'finance.markFixedPaid',
  label: 'Mark bill paid',
  hint: 'Mark a fixed expense / recurring bill (rent, electricity, SIP) as paid for this month.',
  fields: [{ name: 'targetName', label: 'Bill', type: 'text', required: false }],
  execute(f, ctx) {
    const resolved = resolveByName(
      useFinanceStore.getState().fixedExpenses,
      f.fixedExpenseId,
      f.targetName,
      (x) => x.name,
    );
    const amb = ambiguousResult(resolved, 'fixedExpenseId', (x) => x.name, `I couldn't find a fixed expense matching “${f.targetName || ''}”.`);
    if (amb || !resolved.found) return amb ?? { status: 'error', message: 'Fixed expense not found.' };
    const fx = resolved.found;
    useFinanceStore.getState().payFixedExpenseWithAmount(fx.id, fx.amount, ctx.userId);
    rebuildReminders();
    return {
      status: 'done',
      summary: `Marked “${fx.name}” paid (${fmtRupees(fx.amount)}) for this month.`,
      view: { kind: 'finance', target: 'FixedExpenses' },
      undo: () => {
        useFinanceStore.getState().unmarkFixedExpensePaid(fx.id, ctx.userId);
        rebuildReminders();
      },
    };
  },
};

const financeQuerySpend: ActionDef = {
  id: 'finance.querySpend',
  label: 'Spending this month',
  hint: 'Ask how much was spent (optionally in one category).',
  fields: [
    {
      name: 'category',
      label: 'Category',
      type: 'enum',
      required: false,
      options: EXPENSE_CATEGORIES.map((c) => c.name),
    },
    { name: 'period', label: 'Period', type: 'enum', required: false, options: ['thisMonth', 'lastMonth', 'today'], default: 'thisMonth' },
  ],
  execute(f) {
    const now = new Date();
    const period = f.period || 'thisMonth';
    const inPeriod = (t: { type: string; date: string }) => {
      if (t.type === 'income' || t.type === 'credit_card_bill') return false;
      const d = new Date(t.date);
      if (period === 'today') return d.toDateString() === now.toDateString();
      if (period === 'lastMonth') {
        const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        return d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth();
      }
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    };
    const allTxs = useFinanceStore.getState().transactions.filter(inPeriod);
    const txs = f.category ? allTxs.filter((t) => t.category === f.category) : allTxs;
    const total = txs.reduce((s, t) => s + t.amount, 0);
    const where = f.category ? ` on ${f.category}` : '';
    const when = period === 'today' ? 'today' : period === 'lastMonth' ? 'last month' : 'this month';

    // Structured ANSWER payload (big amount + budget bar + top category).
    const budgetRupees = useFinanceStore.getState().monthlyBudget ?? 0;
    const budgetPaise = period === 'thisMonth' && budgetRupees > 0 ? budgetRupees * 100 : undefined;
    const catMap = new Map<string, number>();
    for (const t of allTxs) catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.amount);
    const allTotal = allTxs.reduce((s, t) => s + t.amount, 0);
    const topEntry = [...catMap.entries()].sort((a, b) => b[1] - a[1])[0];
    const detailParts: string[] = [];
    if (budgetPaise) {
      detailParts.push(`${Math.round((total / budgetPaise) * 100)}% of your ${fmtRupees(budgetPaise)} budget.`);
    }
    if (topEntry && allTotal > 0) {
      detailParts.push(`${topEntry[0]} is the top category at ${Math.round((topEntry[1] / allTotal) * 100)}%.`);
    }

    return {
      status: 'done',
      summary: `You spent ${fmtRupees(total)}${where} ${when} across ${txs.length} transaction${txs.length === 1 ? '' : 's'}.`,
      view: { kind: 'finance', target: 'MonthlySpend' },
      answer: {
        amountPaise: total,
        budgetPaise,
        detail: detailParts.length ? detailParts.join(' ') : undefined,
      },
    };
  },
};

// ── Garage ───────────────────────────────────────────────────────────────

function resolveVehicle(name: string | undefined): string | null {
  const vehicles = useGarageStore.getState().vehicles;
  if (!name) return vehicles[0] ?? null;
  const q = name.toLowerCase();
  return (
    vehicles.find((v) => v.toLowerCase() === q) ||
    vehicles.find((v) => v.toLowerCase().includes(q) || q.includes(v.toLowerCase())) ||
    null
  );
}

const garageAddFuel: ActionDef = {
  id: 'garage.addFuel',
  label: 'Add fuel fill',
  hint: 'Log a fuel purchase for a vehicle.',
  fields: [
    { name: 'vehicleName', label: 'Vehicle', type: 'text', required: true },
    { name: 'amountRupees', label: 'Amount (₹)', type: 'money', required: true },
    { name: 'liters', label: 'Liters', type: 'number', required: false },
    { name: 'odometer', label: 'Odometer (km)', type: 'number', required: false },
    { name: 'station', label: 'Fuel station', type: 'text', required: false },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
  ],
  execute(f, ctx) {
    const vehicle = resolveVehicle(f.vehicleName);
    if (!vehicle) {
      return { status: 'error', message: `I don't have a vehicle called “${f.vehicleName}” yet — add it in Garage first.` };
    }
    const amountPaise = Math.round(Number(f.amountRupees) * 100);
    const liters = Number(f.liters) || 0;
    const id = useGarageStore.getState().addFuelFill(
      {
        vehicle,
        amount: amountPaise,
        liters,
        pricePerLiter: liters > 0 ? Math.round(amountPaise / liters) : 0,
        odometer: Number(f.odometer) || 0,
        station: f.station || undefined,
        date: f.dateISO ? dateISOToISO(f.dateISO) : new Date().toISOString(),
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `Fuel logged for ${vehicle}: ${fmtRupees(amountPaise)}${liters ? ` · ${liters} L` : ''}.`,
      view: { kind: 'tab', target: 'GarageTab', screen: 'GarageDashboard' },
      undo: () => useGarageStore.getState().deleteFuelFill(id, ctx.userId),
    };
  },
};

const garageAddService: ActionDef = {
  id: 'garage.addService',
  label: 'Add vehicle service',
  hint: 'Log a vehicle service/maintenance (oil change, repair…).',
  fields: [
    { name: 'vehicleName', label: 'Vehicle', type: 'text', required: true },
    { name: 'serviceType', label: 'Service', type: 'text', required: true, placeholder: 'e.g. Oil change' },
    { name: 'amountRupees', label: 'Cost (₹)', type: 'money', required: false },
    { name: 'odometer', label: 'Odometer (km)', type: 'number', required: false },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const vehicle = resolveVehicle(f.vehicleName);
    if (!vehicle) {
      return { status: 'error', message: `I don't have a vehicle called “${f.vehicleName}” yet — add it in Garage first.` };
    }
    const id = useGarageStore.getState().addMaintenanceLog(
      {
        vehicle,
        serviceType: f.serviceType,
        amount: f.amountRupees ? Math.round(Number(f.amountRupees) * 100) : 0,
        odometer: f.odometer ? Number(f.odometer) : undefined,
        notes: f.notes || undefined,
        date: f.dateISO ? dateISOToISO(f.dateISO) : new Date().toISOString(),
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `Service logged for ${vehicle}: ${f.serviceType}.`,
      view: { kind: 'tab', target: 'GarageTab', screen: 'AllMaintenance' },
      undo: () => useGarageStore.getState().deleteMaintenanceLog(id, ctx.userId),
    };
  },
};

// ── Meals / habits ───────────────────────────────────────────────────────

const mealLog: ActionDef = {
  id: 'meal.log',
  label: 'Log meal',
  hint: 'Log food eaten (breakfast/lunch/snack/dinner).',
  fields: [
    { name: 'name', label: 'Food', type: 'text', required: true },
    {
      name: 'mealType',
      label: 'Meal',
      type: 'enum',
      required: false,
      options: ['breakfast', 'lunch', 'snack', 'dinner'],
    },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
  ],
  execute(f, ctx) {
    const hour = new Date().getHours();
    const mealType =
      f.mealType || (hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : hour < 19 ? 'snack' : 'dinner');
    const id = useMealStore.getState().addEntry(
      {
        date: f.dateISO || todayISO(),
        mealType,
        items: [{ name: f.name, quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 }],
        notes: '',
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `Logged ${mealType} · ${f.name}. (Macros left blank — add details in Meal Logger if you like.)`,
      view: { kind: 'more', target: 'MealLogger' },
      undo: () => useMealStore.getState().deleteEntry(id, ctx.userId),
    };
  },
};

const mealLogWeight: ActionDef = {
  id: 'meal.logWeight',
  label: 'Log weight',
  hint: 'Record body weight in kg.',
  fields: [
    { name: 'weightKg', label: 'Weight (kg)', type: 'number', required: true },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
  ],
  execute(f, ctx) {
    const id = useWeightStore.getState().addEntry(f.dateISO || todayISO(), Number(f.weightKg), '', ctx.userId);
    return {
      status: 'done',
      summary: `Weight logged: ${f.weightKg} kg.`,
      view: { kind: 'more', target: 'WeightTracker' },
      undo: () => useWeightStore.getState().deleteEntry(id, ctx.userId),
    };
  },
};

const habitCheckin: ActionDef = {
  id: 'habit.checkin',
  label: 'Tick habit',
  hint: 'Mark a daily habit done (drink water, cook meals, no junk…).',
  fields: [{ name: 'habitName', label: 'Habit', type: 'text', required: true }],
  execute(f, ctx) {
    const defs = effectiveHabits(useHabitStore.getState().habitOverrides);
    const q = String(f.habitName).toLowerCase();
    const hit =
      defs.find((d) => d.label.toLowerCase() === q) ||
      defs.find((d) => d.label.toLowerCase().includes(q) || q.includes(d.label.toLowerCase())) ||
      defs.find((d) => d.key.toLowerCase() === q);
    if (!hit) {
      return { status: 'error', message: `I don't recognize a habit called “${f.habitName}”. Your habits: ${defs.map((d) => d.label).join(', ')}.` };
    }
    const day = istDayKey(new Date());
    const already = (useHabitStore.getState().days.find((d) => d.day === day)?.habits || []).includes(hit.key);
    useHabitStore.getState().toggleHabit(day, hit.key, ctx.userId);
    return {
      status: 'done',
      summary: already
        ? `${hit.label} was already ticked today — unticked it instead.`
        : `${hit.label} ticked for today. ${hit.emoji}`,
      view: { kind: 'more', target: 'HabitTracker' },
      undo: () => {
        useHabitStore.getState().toggleHabit(day, hit.key, ctx.userId);
      },
    };
  },
};

// ── Personal ─────────────────────────────────────────────────────────────

const personalAddBuy: ActionDef = {
  id: 'personal.addBuy',
  label: 'Add to Buy List',
  hint: 'Add something to the Buy List.',
  fields: [
    { name: 'name', label: 'Item', type: 'text', required: true },
    { name: 'priceRupees', label: 'Price (₹)', type: 'money', required: false },
    { name: 'dateISO', label: 'Remind on', type: 'date', required: false },
    { name: 'link', label: 'Link', type: 'text', required: false },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const id = usePersonalStore.getState().addBuyItem(
      {
        name: f.name,
        price: f.priceRupees ? Math.round(Number(f.priceRupees) * 100) : 0,
        itemDate: f.dateISO || null,
        link: f.link || '',
        notes: f.notes || '',
      },
      ctx.userId,
    );
    rebuildReminders();
    return {
      status: 'done',
      summary: `Added to Buy List: “${f.name}”.`,
      view: { kind: 'more', target: 'BuyList' },
      undo: () => {
        usePersonalStore.getState().deleteBuyItem(id, ctx.userId);
        rebuildReminders();
      },
    };
  },
};

const personalAddGrocery: ActionDef = {
  id: 'personal.addGrocery',
  label: 'Add to Grocery List',
  hint: 'Add something to the Grocery List.',
  fields: [
    { name: 'name', label: 'Item', type: 'text', required: true },
    { name: 'quantity', label: 'Quantity', type: 'text', required: false, placeholder: 'e.g. 2 kg' },
    { name: 'priceRupees', label: 'Price (₹)', type: 'money', required: false },
    { name: 'dateISO', label: 'Remind on', type: 'date', required: false },
    { name: 'link', label: 'Link', type: 'text', required: false },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const id = usePersonalStore.getState().addGroceryItem(
      {
        name: f.name,
        quantity: f.quantity || '',
        price: f.priceRupees ? Math.round(Number(f.priceRupees) * 100) : 0,
        itemDate: f.dateISO || null,
        link: f.link || '',
        notes: f.notes || '',
      },
      ctx.userId,
    );
    rebuildReminders();
    return {
      status: 'done',
      summary: `Added to Grocery List: “${f.name}”${f.quantity ? ` (${f.quantity})` : ''}.`,
      view: { kind: 'more', target: 'GroceryList' },
      undo: () => {
        usePersonalStore.getState().deleteGroceryItem(id, ctx.userId);
        rebuildReminders();
      },
    };
  },
};

const personalAddEssential: ActionDef = {
  id: 'personal.addEssential',
  label: 'Add routine essential',
  hint: 'Save a repeat-use product (perfume, shampoo, sunscreen…) with an optional reminder.',
  fields: [
    { name: 'name', label: 'Product', type: 'text', required: true },
    {
      name: 'category',
      label: 'Category',
      type: 'enum',
      required: false,
      options: [...ROUTINE_CATEGORIES],
      default: 'Personal Care',
    },
    { name: 'brand', label: 'Brand / size', type: 'text', required: false },
    { name: 'priceRupees', label: 'Price (₹)', type: 'money', required: false },
    { name: 'link', label: 'Link', type: 'text', required: false },
    { name: 'reminderDate', label: 'Reminder date', type: 'date', required: false },
    { name: 'reminderTime', label: 'Reminder time', type: 'time', required: false, default: '09:00' },
    { name: 'repeatDays', label: 'Repeat every (days)', type: 'int', required: false, default: 0 },
    { name: 'notes', label: 'Extra info', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const id = usePersonalStore.getState().addRoutineEssential(
      {
        name: f.name,
        category: f.category || 'Personal Care',
        brand: f.brand || '',
        price: f.priceRupees ? Math.round(Number(f.priceRupees) * 100) : 0,
        link: f.link || '',
        reminderDate: f.reminderDate || null,
        reminderTime: f.reminderTime || '09:00',
        repeatDays: Number(f.repeatDays) || 0,
        notes: f.notes || '',
        status: 'Using',
        lastPurchasedDate: null,
      },
      ctx.userId,
    );
    rebuildReminders();
    return {
      status: 'done',
      summary: `Saved essential: “${f.name}”${f.reminderDate ? ` · reminder ${f.reminderDate}` : ''}.`,
      view: { kind: 'more', target: 'RoutineEssentials', params: { essentialId: id } },
      undo: () => {
        usePersonalStore.getState().deleteRoutineEssential(id, ctx.userId);
        rebuildReminders();
      },
    };
  },
};

const personalAddNote: ActionDef = {
  id: 'personal.addNote',
  label: 'Add note',
  hint: 'Save a personal note.',
  fields: [
    { name: 'content', label: 'Note', type: 'text', required: true },
    { name: 'title', label: 'Title', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const title = f.title || String(f.content).slice(0, 40);
    const id = usePersonalStore.getState().addNote(title, String(f.content), ctx.userId);
    return {
      status: 'done',
      summary: `Note saved: “${title}”.`,
      view: { kind: 'more', target: 'PersonalNotes' },
      undo: () => usePersonalStore.getState().deleteNote(id, ctx.userId),
    };
  },
};

const personalAddGoal: ActionDef = {
  id: 'personal.addGoal',
  label: 'Add goal',
  hint: 'Add a 2026 goal to the Goals tracker.',
  fields: [{ name: 'name', label: 'Goal', type: 'text', required: true }],
  execute(f, ctx) {
    const goal = usePersonalStore.getState().addGoal(f.name, ctx.userId);
    return {
      status: 'done',
      summary: `Goal added: “${f.name}”.`,
      view: { kind: 'more', target: 'GoalsTracker' },
      undo: () => usePersonalStore.getState().deleteGoal(goal.id, ctx.userId),
    };
  },
};

// ── People / career / medication ─────────────────────────────────────────

const peopleAdd: ActionDef = {
  id: 'people.add',
  label: 'Add contact',
  hint: 'Add a person to the Keep-in-Touch list.',
  fields: [
    { name: 'name', label: 'Name', type: 'text', required: true },
    {
      name: 'cadence',
      label: 'Catch up every',
      type: 'enum',
      required: false,
      options: ['weekly', 'monthly', 'days_45', 'custom'],
      default: 'monthly',
    },
    { name: 'intervalDays', label: 'Custom interval (days)', type: 'int', required: false },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const id = usePeopleStore.getState().addPerson(
      {
        name: f.name,
        notes: f.notes || '',
        cadence: f.cadence || 'monthly',
        intervalDays: f.cadence === 'custom' ? Number(f.intervalDays) || 30 : undefined,
        lastContactedAt: new Date().toISOString(),
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `Added ${f.name} to Keep in Touch.`,
      view: { kind: 'more', target: 'People' },
      undo: () => usePeopleStore.getState().deletePerson(id, ctx.userId),
    };
  },
};

const peopleMarkContacted: ActionDef = {
  id: 'people.markContacted',
  label: 'Mark contacted',
  hint: 'Say you caught up with a person (resets their reminder).',
  fields: [{ name: 'targetName', label: 'Person', type: 'text', required: false }],
  execute(f, ctx) {
    const resolved = resolveByName(usePeopleStore.getState().people, f.personId, f.targetName, (p) => p.name);
    const amb = ambiguousResult(resolved, 'personId', (p) => p.name, `I couldn't find “${f.targetName || ''}” in Keep in Touch.`);
    if (amb || !resolved.found) return amb ?? { status: 'error', message: 'Person not found.' };
    const person = resolved.found;
    const prev = { lastContactedAt: person.lastContactedAt, nextDueAt: person.nextDueAt };
    usePeopleStore.getState().markContacted(person.id, ctx.userId);
    return {
      status: 'done',
      summary: `Marked ${person.name} as contacted — next reminder pushed out.`,
      view: { kind: 'more', target: 'People' },
      undo: () => usePeopleStore.getState().updatePerson(person.id, prev, ctx.userId),
    };
  },
};

const careerAddEvent: ActionDef = {
  id: 'career.addEvent',
  label: 'Add career event',
  hint: 'Log a career milestone (promotion, interview, achievement…).',
  fields: [
    { name: 'name', label: 'Event', type: 'text', required: true },
    { name: 'dateISO', label: 'Date', type: 'date', required: false },
    { name: 'type', label: 'Type', type: 'enum', required: false, options: ['up', 'down', 'balance'], default: 'balance' },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    const id = useCareerStore.getState().addEvent(
      {
        name: f.name,
        date: f.dateISO ? dateISOToISO(f.dateISO) : new Date().toISOString(),
        type: f.type || 'balance',
        notes: f.notes || '',
      },
      ctx.userId,
    );
    return {
      status: 'done',
      summary: `Career event logged: “${f.name}”.`,
      view: { kind: 'more', target: 'CareerTracker' },
      undo: () => useCareerStore.getState().deleteEvent(id, ctx.userId),
    };
  },
};

const medicationAdd: ActionDef = {
  id: 'medication.add',
  label: 'Add medication reminder',
  hint: 'Set up a pill/medication reminder with daily times.',
  fields: [
    { name: 'name', label: 'Medicine', type: 'text', required: true },
    { name: 'dosage', label: 'Dosage', type: 'text', required: false, placeholder: 'e.g. 500 mg' },
    {
      name: 'timesText',
      label: 'Times (e.g. 08:00, 20:00)',
      type: 'text',
      required: true,
      placeholder: '08:00, 20:00',
    },
    { name: 'notes', label: 'Notes', type: 'text', required: false },
  ],
  execute(f, ctx) {
    // Accept voice-style times ("8 AM", "8:00 pm") by converting to 24h first.
    const normalized = String(f.timesText || '')
      .replace(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/gi, (_m, h: string, min: string | undefined, ap: string) => {
        let hour = parseInt(h, 10);
        const isPm = ap.toLowerCase() === 'pm';
        if (isPm && hour < 12) hour += 12;
        if (!isPm && hour === 12) hour = 0;
        return `${String(hour).padStart(2, '0')}:${min || '00'}`;
      });
    const times = parseDoseTimes(normalized);
    if (!times.length) {
      return { status: 'error', message: 'I need at least one time like “8:00 AM” or “8 AM and 8 PM”.' };
    }
    const id = useMedicationsStore.getState().addMedication(
      { name: f.name, dosage: f.dosage || '', times, notes: f.notes || '' },
      ctx.userId,
    );
    rebuildReminders();
    return {
      status: 'done',
      summary: `Medication reminder set: ${f.name} at ${times.join(', ')}.`,
      view: { kind: 'more', target: 'PillReminder' },
      undo: () => {
        useMedicationsStore.getState().deleteMedication(id, ctx.userId);
        rebuildReminders();
      },
    };
  },
};

// ── Query / navigation ───────────────────────────────────────────────────

const taskQueryToday: ActionDef = {
  id: 'task.queryToday',
  label: 'Today’s tasks',
  hint: 'Ask what tasks are due today.',
  fields: [],
  execute() {
    const today = toLocalISODate(new Date());
    const due = useTasksStore
      .getState()
      .tasks.filter((t) => !t.completed && t.dueDate.slice(0, 10) === today || (!t.completed && toLocalISODate(new Date(t.dueDate)) === today));
    const names = due.slice(0, 3).map((t) => t.name);
    return {
      status: 'done',
      summary: due.length
        ? `You have ${due.length} task${due.length === 1 ? '' : 's'} due today${names.length ? `: ${names.join(', ')}${due.length > 3 ? '…' : ''}` : ''}.`
        : 'No tasks are due today. Clear slate!',
      view: { kind: 'tab', target: 'TasksTab', screen: 'TasksDashboard' },
    };
  },
};

const MORE_STACK_TARGETS = new Set([
  'BuyList',
  'GroceryList',
  'RoutineEssentials',
  'PersonalNotes',
  'Offers',
  'PillReminder',
  'People',
  'CareerTracker',
  'MealLogger',
  'SleepTracker',
  'HabitTracker',
  'WeeklyDiary',
  'WeightTracker',
]);

const FINANCE_TARGETS = new Set([
  'FinanceHome',
  'MonthlySpend',
  'FixedExpenses',
  'CreditCards',
  'BankAccounts',
  'LentBorrowed',
]);

const navOpen: ActionDef = {
  id: 'nav.open',
  label: 'Open screen',
  hint: 'Open/navigate to a screen in the app.',
  fields: [
    {
      name: 'target',
      label: 'Screen',
      type: 'enum',
      required: true,
      options: [...NAV_TARGETS],
    },
  ],
  execute(f) {
    const target = String(f.target);
    if (MORE_STACK_TARGETS.has(target)) return { status: 'done', summary: `Opening ${target}…`, view: { kind: 'more', target } };
    if (FINANCE_TARGETS.has(target)) return { status: 'done', summary: `Opening ${target}…`, view: { kind: 'finance', target } };
    const tabByScreen: Record<string, string> = {
      MainHome: 'HomeTab',
      TasksDashboard: 'TasksTab',
      GarageDashboard: 'GarageTab',
      AllMaintenance: 'GarageTab',
      InvestmentsDashboard: 'InvestmentsTab',
    };
    return {
      status: 'done',
      summary: `Opening ${target}…`,
      view: { kind: 'tab', target: tabByScreen[target] || 'HomeTab', screen: target },
    };
  },
};

export const INTENT_REGISTRY: ActionDef[] = [
  taskAdd,
  taskUpdate,
  taskComplete,
  taskDelete,
  taskReschedule,
  financeAddExpense,
  financeAddIncome,
  financeAddLent,
  financeMarkFixedPaid,
  financeQuerySpend,
  garageAddFuel,
  garageAddService,
  mealLog,
  mealLogWeight,
  habitCheckin,
  personalAddBuy,
  personalAddGrocery,
  personalAddEssential,
  personalAddNote,
  personalAddGoal,
  peopleAdd,
  peopleMarkContacted,
  careerAddEvent,
  medicationAdd,
  taskQueryToday,
  navOpen,
];

const byId = new Map(INTENT_REGISTRY.map((d) => [d.id, d]));

export function getActionDef(intentId: string): ActionDef | undefined {
  return byId.get(intentId);
}

export async function executeIntent(
  intentId: string,
  fields: Record<string, any>,
  ctx: ExecContext,
): Promise<ExecResult> {
  const def = byId.get(intentId);
  if (!def) return { status: 'error', message: 'That action isn’t available yet.' };
  try {
    return await def.execute(fields, ctx);
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Something went wrong while doing that.' };
  }
}
