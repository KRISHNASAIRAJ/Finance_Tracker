/**
 * Tasks module Zustand store — tasks with subtasks, recurrence, priority, and
 * sync queue integration for offline-first CRUD.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type RecurrenceType = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface Subtask {
  id: string;
  name: string;
  completed: boolean;
}

export interface Task {
  id: string;
  name: string;
  description?: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  dueDate: string;
  completed: boolean;
  completedAt: string | null;
  subtasks: Subtask[];
  recurrence: RecurrenceType;
}

function enqueueThenFlush(entity: string, action: "create" | "update" | "delete", payload: Record<string, unknown>) {
  try {
    const { enqueue, processSyncQueue } = require('../../services/syncQueue');
    enqueue(entity, action, payload).finally(() => {
      setTimeout(() => {
        processSyncQueue().catch((e: Error) => console.warn('[TasksStore] flush failed:', e));
      }, 200);
    }).catch((e: Error) => console.warn('[TasksStore] enqueue failed:', e));
  } catch (e) { console.warn('[TasksStore] sync require failed:', e); }
}

/**
 * Keep the task's due-time notification in sync with its state.
 * Completed/deleted → cancel; open with a future due date → (re)schedule.
 * Lazy require: notificationService imports this store (circular otherwise).
 */
function syncTaskReminder(task: Task | undefined, forceCancel = false) {
  if (!task && !forceCancel) return;
  try {
    const svc = require('../../services/notificationService');
    if (!task || forceCancel || task.completed) {
      if (task) svc.cancelTaskReminder(task.id).catch(() => {});
    } else {
      svc.scheduleTaskReminder(task).catch(() => {});
    }
  } catch (e) { console.warn('[TasksStore] reminder sync failed:', e); }
}

function getNextDueDate(currentDue: string, recurrence: RecurrenceType): string {
  const d = new Date(currentDue);
  switch (recurrence) {
    case 'daily': d.setDate(d.getDate() + 1); break;
    case 'weekdays': {
      d.setDate(d.getDate() + 1);
      while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
      break;
    }
    case 'weekly': d.setDate(d.getDate() + 7); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    default: return currentDue;
  }
  return d.toISOString();
}

/**
 * Stable id for the next occurrence of a recurring task. MUST match web's
 * `recurringInstanceId` (web/src/lib/taskSync.ts) exactly: `rec_<id>_<date>`.
 * Phone and web completing the same occurrence must upsert the SAME row —
 * mobile previously used a random id, so complete → uncomplete → complete
 * (or completing on both devices) spawned duplicate next tasks.
 */
export function recurringInstanceId(sourceId: string, nextDue: string): string {
  return `rec_${sourceId}_${nextDue.slice(0, 10)}`;
}

/**
 * Collapse duplicate occurrences left behind by the old random-id spawns:
 * open recurring tasks with identical name/priority/description/recurrence
 * and due-date day are the same occurrence. Keeps the deterministic rec_
 * row when one exists.
 */
export function dedupeRecurringOccurrences(tasks: Task[]): { tasks: Task[]; droppedIds: string[] } {
  const seen = new Map<string, Task>();
  const keep = new Set<Task>();
  const droppedIds: string[] = [];
  for (const t of tasks) {
    if (t.completed || t.recurrence === 'none') {
      keep.add(t);
      continue;
    }
    const key = [t.name, t.priority, t.description ?? '', t.recurrence, t.dueDate.slice(0, 10)].join('|');
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, t);
      keep.add(t);
      continue;
    }
    if (!prev.id.startsWith('rec_') && t.id.startsWith('rec_')) {
      keep.delete(prev);
      droppedIds.push(prev.id);
      seen.set(key, t);
      keep.add(t);
    } else {
      droppedIds.push(t.id);
    }
  }

  // A recurring task only ever has ONE open occurrence: extra copies across
  // different due days come from the old spawn bug or completing the same
  // occurrence on two devices. Keep the current/next one (nearest upcoming,
  // else the latest overdue) so the chore is not lost and the list is clean.
  const now = Date.now();
  const rank = (t: Task) => {
    const delta = new Date(t.dueDate).getTime() - now;
    return delta >= 0 ? delta : 1e12 - delta;
  };
  const series = new Map<string, Task>();
  for (const t of tasks) {
    if (!keep.has(t) || t.completed || t.recurrence === 'none') continue;
    const key = [t.name, t.priority, t.description ?? '', t.recurrence].join('|');
    const prev = series.get(key);
    if (!prev) {
      series.set(key, t);
      continue;
    }
    const next = rank(t) < rank(prev) ? t : prev;
    const drop = next === t ? prev : t;
    keep.delete(drop);
    droppedIds.push(drop.id);
    series.set(key, next);
  }
  return { tasks: tasks.filter((t) => keep.has(t)), droppedIds };
}

/**
 * Collapse rows that share an id. A double-merge race (initial sync and a
 * realtime pull both setting state from stale snapshots) can leave the SAME
 * row twice in the persisted array; the first copy wins because both copies
 * describe the same row.
 */
export function dedupeTasksById(tasks: Task[]): Task[] {
  const seen = new Set<string>();
  const out: Task[] = [];
  for (const t of tasks) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}

/**
 * Initial-sync merge: local wins, cloud rows are only added when their id is
 * unknown locally and has no pending local op. Add-only on purpose —
 * local-only tasks may be brand-new offline rows that have not been pushed
 * yet, so this merge must never drop them (the later pull reconciles).
 */
export function mergeInitialCloudTasks(
  local: Task[],
  remote: Task[],
  pendingIds: Set<string>,
): Task[] {
  const byId = new Map<string, Task>();
  for (const t of local) {
    if (!byId.has(t.id)) byId.set(t.id, t);
  }
  for (const r of remote) {
    if (byId.has(r.id) || pendingIds.has(`tasks|${r.id}`)) continue;
    byId.set(r.id, r);
  }
  return Array.from(byId.values());
}

function makeTaskPayload(id: string, userId: string | undefined | null, name: string, description: string | undefined | null, priority: string, dueDate: string, isCompleted: boolean, subtasks: Subtask[], recurrence: string, completedAt: string | null = null) {
  return {
    id, user_id: userId || null, title: name,
    description: description ?? null, priority,
    due_date: dueDate, is_completed: isCompleted,
    completed_at: completedAt,
    subtasks: JSON.stringify(subtasks), recurrence,
  };
}

function findTaskById(tasks: Task[], id: string): Task | undefined {
  return tasks.find((t) => t.id === id);
}

function syncTask(task: Task, userId?: string): void {
  enqueueThenFlush('tasks', 'create', makeTaskPayload(task.id, userId, task.name, task.description, task.priority, task.dueDate, task.completed, task.subtasks, task.recurrence, task.completedAt));
  syncTaskReminder(task);
}

/**
 * Collapse the recurring-series copies after a mutation and delete the
 * dropped rows in the cloud too, or the next pull re-adds them. Returns the
 * pruned list (the same array when nothing was dropped).
 */
function pruneRecurringSeries(tasks: Task[], userId?: string): Task[] {
  const { tasks: pruned, droppedIds } = dedupeRecurringOccurrences(tasks);
  if (droppedIds.length === 0) return tasks;
  for (const dropId of droppedIds) {
    enqueueThenFlush('tasks', 'delete', { id: dropId, user_id: userId || null });
    syncTaskReminder(findTaskById(tasks, dropId), true);
  }
  return pruned;
}

interface TasksState {
  tasks: Task[];
  addTask: (task: Omit<Task, 'id' | 'completed' | 'completedAt' | 'subtasks' | 'recurrence'> & { subtasks: string[]; recurrence?: RecurrenceType }, userId?: string) => void;
  updateTask: (id: string, updatedFields: Partial<Omit<Task, 'id' | 'subtasks'>>, userId?: string) => void;
  editTask: (id: string, data: { name: string; description?: string; priority: Task['priority']; dueDate: string; subtasks: string[]; recurrence: RecurrenceType }, userId?: string) => void;
  toggleTaskCompleted: (id: string, userId?: string) => void;
  deleteTask: (id: string, userId?: string) => void;
  toggleSubtaskCompleted: (taskId: string, subtaskId: string, userId?: string) => void;
  purgeOldCompletedTasks: () => void;
}

export const useTasksStore = create<TasksState>()(
  persist(
    (set, get) => ({
      tasks: [],
      addTask: (newTaskData, userId) => {
        const subtasks: Subtask[] = newTaskData.subtasks.map((name, index) => ({
          id: `${Math.random().toString(36).substring(2, 9)}-${index}`,
          name,
          completed: false,
        }));
        const newTask: Task = {
          id: Math.random().toString(36).substring(2, 9),
          name: newTaskData.name,
          description: newTaskData.description,
          priority: newTaskData.priority,
          dueDate: newTaskData.dueDate,
          completed: false,
          completedAt: null,
          subtasks,
          recurrence: newTaskData.recurrence ?? 'none',
        };
        set((state) => ({ tasks: [newTask, ...state.tasks] }));
        enqueueThenFlush('tasks', 'create', makeTaskPayload(newTask.id, userId, newTask.name, newTask.description, newTask.priority, newTask.dueDate, false, subtasks, newTask.recurrence, null));
        syncTaskReminder(newTask);
      },
      updateTask: (id, updatedFields, userId) => {
        set((state) => ({ tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...updatedFields } : t)) }));
        const task = findTaskById(get().tasks, id);
        if (task) {
          syncTask(task, userId);
        }
        const pruned = pruneRecurringSeries(get().tasks, userId);
        if (pruned !== get().tasks) set({ tasks: pruned });
      },
      editTask: (id, data, userId) => {
        const existingTask = get().tasks.find((t) => t.id === id);
        const prevSubtasks = existingTask?.subtasks ?? [];
        const subtasks: Subtask[] = data.subtasks.map((name, index) => {
          const existing = prevSubtasks.find((s) => s.name === name);
          return existing ? { ...existing } : { id: `${Math.random().toString(36).substring(2, 9)}-${index}`, name, completed: false };
        });
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === id ? { ...t, name: data.name, description: data.description, priority: data.priority, dueDate: data.dueDate, subtasks, recurrence: data.recurrence } : t
          ),
        }));
        const task = findTaskById(get().tasks, id);
        if (task) {
          syncTask(task, userId);
        }
        const pruned = pruneRecurringSeries(get().tasks, userId);
        if (pruned !== get().tasks) set({ tasks: pruned });
      },
      toggleTaskCompleted: (id, userId) => {
        const task = findTaskById(get().tasks, id);
        if (!task) return;
        const newCompleted = !task.completed;
        const completedAt = newCompleted ? new Date().toISOString() : null;

        if (newCompleted && task.recurrence !== 'none') {
          const nextDate = getNextDueDate(task.dueDate, task.recurrence);
          const resetSubtasks = task.subtasks.map((st) => ({ ...st, completed: false }));
          const nextId = recurringInstanceId(task.id, nextDate);
          const alreadySpawned = get().tasks.some((t) => t.id === nextId);
          const nextTask: Task = {
            id: nextId,
            name: task.name,
            description: task.description,
            priority: task.priority,
            dueDate: nextDate,
            completed: false,
            completedAt: null,
            subtasks: resetSubtasks,
            recurrence: task.recurrence,
          };
          // Insert (unless this occurrence was already spawned) and collapse
          // any legacy random-id duplicates of the same occurrence.
          const candidate = alreadySpawned ? get().tasks : [nextTask, ...get().tasks];
          const completedCandidate = candidate.map((t) =>
            t.id === id ? { ...t, completed: newCompleted, completedAt } : t
          );
          const { tasks: dedupedTasks, droppedIds } = dedupeRecurringOccurrences(completedCandidate);
          set({ tasks: dedupedTasks });
          for (const dropId of droppedIds) {
            enqueueThenFlush('tasks', 'delete', { id: dropId, user_id: userId || null });
            syncTaskReminder(get().tasks.find((t) => t.id === dropId), true);
          }
          if (!alreadySpawned) {
            enqueueThenFlush('tasks', 'create', makeTaskPayload(nextTask.id, userId, nextTask.name, nextTask.description, nextTask.priority, nextTask.dueDate, false, resetSubtasks, nextTask.recurrence, null));
            syncTaskReminder(nextTask);
          }
        } else {
          set((state) => ({ tasks: state.tasks.map((t) => (t.id === id ? { ...t, completed: newCompleted, completedAt } : t)) }));
        }
        enqueueThenFlush('tasks', 'create', makeTaskPayload(id, userId, task.name, task.description, task.priority, task.dueDate, newCompleted, task.subtasks, task.recurrence, completedAt));
        // Completed → cancel the pending due-time reminder; re-opened → reschedule.
        syncTaskReminder({ ...task, completed: newCompleted });
      },
      deleteTask: (id, userId) => {
        const task = findTaskById(get().tasks, id);
        set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id) }));
        enqueueThenFlush('tasks', 'delete', { id, user_id: userId || null });
        syncTaskReminder(task, true);
        // Deleting one copy of a recurring chore removes its siblings too.
        const pruned = pruneRecurringSeries(get().tasks, userId);
        if (pruned !== get().tasks) set({ tasks: pruned });
      },
      toggleSubtaskCompleted: (taskId, subtaskId, userId) => {
        set((state) => ({
          tasks: state.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const updatedSubtasks = t.subtasks.map((st) => st.id === subtaskId ? { ...st, completed: !st.completed } : st);
            return { ...t, subtasks: updatedSubtasks };
          }),
        }));
        const task = get().tasks.find((t) => t.id === taskId);
        if (task) {
          enqueueThenFlush('tasks', 'create', makeTaskPayload(task.id, userId, task.name, task.description, task.priority, task.dueDate, task.completed, task.subtasks, task.recurrence, task.completedAt));
        }
      },
      purgeOldCompletedTasks: () => {
        const cutoff = Date.now() - 7 * 86400000;
        const purged = get().tasks.filter(
          (t) => t.completed && t.completedAt && new Date(t.completedAt).getTime() <= cutoff,
        );
        set((state) => ({
          tasks: state.tasks.filter((t) => {
            if (!t.completed || !t.completedAt) return true;
            return new Date(t.completedAt).getTime() > cutoff;
          }),
        }));
        // Enqueue cloud deletes too, otherwise the next pull resurrects them.
        for (const t of purged) {
          enqueueThenFlush('tasks', 'delete', { id: t.id, user_id: null });
          syncTaskReminder(t, true);
        }
      },
    }),
    {
      name: 'meridian-tasks-storage',
      storage: createJSONStorage(() => AsyncStorage),
      // Heal duplicate rows persisted by older double-merge races: collapse by
      // id on every rehydration so a stored array can never render twice.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<TasksState>;
        return {
          ...current,
          ...p,
          tasks: dedupeTasksById((p.tasks ?? current.tasks) as Task[]),
        };
      },
    }
  )
);
