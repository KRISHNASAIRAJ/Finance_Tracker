/**
 * Tasks sync hook — bidirectional sync of tasks with Supabase, auto-creates
 * recurring task instances on load.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../services/supabaseClient";
import { useAuth } from "../../../services/AuthProvider";
import type { Task, Subtask } from "../store";
import { reuseLocalRefs, waitForHydration } from "../../../services/reconcileList";
import { unionPeekPendingInto } from "../../../services/pendingRegistry";

interface SyncState {
  loading: boolean;
  error: string | null;
  lastSyncAt: Date | null;
}

let _hasSeeded = false;

export function useTasksSync() {
  const { user } = useAuth();
  const [state, setState] = useState<SyncState>({
    loading: true,
    error: null,
    lastSyncAt: null,
  });
  const synced = useRef(false);

  useEffect(() => {
    if (!user || synced.current) return;
    synced.current = true;
    doInitialSync(
      (s: Partial<SyncState>) => setState((prev) => ({ ...prev, ...s })),
      user.id
    );
  }, [user]);

  const pullFromCloud = useCallback(async () => {
    if (!user) return;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    await doPull(user.id);
    setState((prev) => ({ ...prev, loading: false, lastSyncAt: new Date() }));
  }, [user]);

  return { ...state, pullFromCloud };
}

function getStore() {
  const storeModule = require("../store");
  return storeModule.useTasksStore;
}

async function flushQueueForce() {
  try {
    const { processSyncQueue } = require("../../../services/syncQueue");
    await processSyncQueue(true);
  } catch (_e) { /* will retry on next pull / CRUD */  __DEV__ && console.warn('[useTasksSync] suppressed error', _e); }
}

function mapTaskRow(r: Record<string, unknown>): Task {
  let subtasks: Subtask[] = [];
  try {
    if (r.subtasks && typeof r.subtasks === 'string') {
      subtasks = JSON.parse(r.subtasks as string);
    }
  } catch (e) { /* no-op */  __DEV__ && console.warn('[useTasksSync] suppressed error', e); }
  return {
    id: r.id as string,
    name: r.title as string ?? "",
    description: r.description as string ?? undefined,
    priority: (r.priority as string ?? "medium") as Task['priority'],
    dueDate: r.due_date as string ?? new Date().toISOString(),
    completed: (r.is_completed as boolean) ?? false,
    completedAt: (r.completed_at as string ?? null),
    subtasks,
    recurrence: (r.recurrence as string ?? "none") as Task['recurrence'],
  };
}

/** Recovery path: replace local tasks with cloud tasks, no queue flush. */
export async function forcePullTasks(userId: string): Promise<void> {
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId);
  if (error || !data) {
    console.warn('[TasksSync] force pull failed:', error?.message);
    return;
  }
  const { dedupeRecurringOccurrences, dedupeTasksById } = require("../store");
  getStore().setState({
    tasks: dedupeRecurringOccurrences(dedupeTasksById((data as Array<Record<string, unknown>>).map(mapTaskRow))).tasks,
  });
}

async function doPull(userId: string) {
  // Flush local changes to the cloud FIRST so the pull cannot resurrect stale
  // cloud data over edits the user just made (completing a task, deleting one).
  await flushQueueForce();
  await waitForHydration(getStore());

  let pendingIds: Set<string> = new Set();
  try {
    const { getPendingEntityIds } = require("../../../services/syncQueue");
    pendingIds = await getPendingEntityIds();
  } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useTasksSync] suppressed error', _e); }

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId);

  if (error) {
    console.warn('[TasksSync] doPull error:', error.message);
    return;
  }

  if (!data || data.length === 0) {
    // Cloud has no tasks — push all local tasks up (bidirectional sync)
    await seedTasks(userId);
    return;
  }

  const store = getStore();
  const localState = store.getState();

  // Push only tasks that are missing in cloud (brand-new offline tasks).
  // Edits travel through the never-drop sync queue; cloud-wins merge below
  // keeps the local store in sync with the cloud.
  const cloudIds = new Set((data as Array<Record<string, unknown>>).map((r) => r.id as string));
  const localOnly = localState.tasks.filter((t: Task) => !cloudIds.has(t.id));
  if (localOnly.length > 0) {
    const rows = localOnly.map((t: Task) => ({
      id: t.id,
      user_id: userId,
      title: t.name,
      description: t.description ?? null,
      priority: t.priority,
      due_date: t.dueDate,
      is_completed: t.completed,
      completed_at: t.completedAt,
      subtasks: JSON.stringify(t.subtasks),
      recurrence: t.recurrence,
    }));
    supabase.from("tasks").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[TasksSync] pushMissing tasks:', error.message);
    });
  }

  const remoteTasks: Task[] = (data as Array<Record<string, unknown>>).map((r) => {
    let subtasks: Subtask[] = [];
    try {
      if (r.subtasks && typeof r.subtasks === 'string') {
        subtasks = JSON.parse(r.subtasks as string);
      }
    } catch (e) { /* no-op */ __DEV__ && console.warn('[useTasksSync] suppressed error', e); }
    return {
      id: r.id as string,
      name: r.title as string ?? "",
      description: r.description as string ?? undefined,
      priority: (r.priority as string ?? "medium") as Task['priority'],
      dueDate: r.due_date as string ?? new Date().toISOString(),
      completed: (r.is_completed as boolean) ?? false,
      completedAt: (r.completed_at as string) ?? null,
      subtasks,
      recurrence: (r.recurrence as string ?? "none") as Task['recurrence'],
    };
  });

  // Protect rows with pending local ops from being overwritten by the cloud.
  // Their local state is newer and still waiting to sync. Union merge-time
  // pending first: edits made during the fetch above are not in the
  // pre-fetch snapshot (same flip-flop class as notes/habits).
  unionPeekPendingInto(pendingIds);
  const safeRemote = remoteTasks.filter((r) => !pendingIds.has(`tasks|${r.id}`));

  // Cloud-wins merge: replace matching local tasks with cloud versions,
  // keep local-only tasks (they were just pushed above)
  const remoteById = new Map(safeRemote.map((r) => [r.id, r]));
  const mergedRaw = localState.tasks.map((t: Task) => remoteById.get(t.id) ?? t);
  for (const r of safeRemote) {
    if (!localState.tasks.some((t: Task) => t.id === r.id)) mergedRaw.push(r);
  }
  // Collapse duplicate next-occurrences left by the old random-id spawns and
  // delete the dropped rows in the cloud too, or the next pull revives them.
  const { dedupeRecurringOccurrences, dedupeTasksById } = require("../store");
  const { tasks: merged, droppedIds } = dedupeRecurringOccurrences(dedupeTasksById(mergedRaw));
  if (droppedIds.length > 0) {
    try {
      const { enqueue } = require("../../../services/syncQueue");
      for (const dropId of droppedIds) {
        enqueue('tasks', 'delete', { id: dropId, user_id: userId });
      }
      // Flush now: an unflushed delete means the next launch re-adds the row.
      void flushQueueForce();
    } catch (_e) { /* best-effort cleanup */ }
  }
  const reusedTasks = reuseLocalRefs(localState.tasks, merged);
  if (reusedTasks !== localState.tasks) {
    store.setState({ tasks: reusedTasks });
  }
}

async function doInitialSync(
  setState: (s: Partial<SyncState>) => void,
  userId: string
) {
  await waitForHydration(getStore());
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId);

  if (error) {
    console.warn('[TasksSync] doInitialSync error:', error.message);
    _hasSeeded = true;
    setState({ loading: false, error: `tasks: ${error.message}` });
    return;
  }

  if (data && data.length > 0) {
    // Pending local ops (a delete not yet flushed, an edit awaiting retry)
    // must win over their cloud rows, or every launch resurrects them.
    let pendingIds: Set<string> = new Set();
    try {
      const { getPendingEntityIds } = require("../../../services/syncQueue");
      pendingIds = await getPendingEntityIds();
    } catch (_e) { /* no pending protection available — proceed */  __DEV__ && console.warn('[useTasksSync] suppressed error', _e); }
    unionPeekPendingInto(pendingIds);

    const store = getStore();
    const localState = store.getState();
    const remoteTasks: Task[] = (data as Array<Record<string, unknown>>).map(mapTaskRow);
    // Local wins; unknown cloud rows are added once, by id.
    const { mergeInitialCloudTasks, dedupeRecurringOccurrences } = require("../store");
    const mergedRaw = mergeInitialCloudTasks(localState.tasks, remoteTasks, pendingIds);
    // Collapse duplicate occurrences and remove them from the cloud too, or
    // the next launch re-adds them (the "duplicated after every update"
    // loop: dedupe enqueued deletes that were never flushed).
    const { tasks: merged, droppedIds } = dedupeRecurringOccurrences(mergedRaw);
    if (droppedIds.length > 0) {
      try {
        const { enqueue } = require("../../../services/syncQueue");
        for (const dropId of droppedIds) {
          enqueue('tasks', 'delete', { id: dropId, user_id: userId });
        }
        void flushQueueForce();
      } catch (_e) { /* best-effort cleanup */ }
    }
    const reusedTasks = reuseLocalRefs(localState.tasks, merged);
    if (reusedTasks !== localState.tasks) {
      store.setState({ tasks: reusedTasks });
    }
  } else if (!_hasSeeded) {
    await seedTasks(userId);
  }

  _hasSeeded = true;
  setState({ loading: false, error: null, lastSyncAt: new Date() });
}

async function seedTasks(userId: string) {
  const store = getStore();
  const state = store.getState();
  const items = state.tasks as Task[];
  if (items.length === 0) return;
  const rows = items.map((t) => ({
    id: t.id,
    user_id: userId,
    title: t.name,
    description: t.description ?? null,
    priority: t.priority,
    due_date: t.dueDate,
    is_completed: t.completed,
    completed_at: t.completedAt,
    subtasks: JSON.stringify(t.subtasks),
    recurrence: t.recurrence,
  }));
  supabase.from("tasks").upsert(rows, { onConflict: "id" }).then(({ error }) => {
      if (error) console.warn('[TasksSync] seedTasks upsert error:', error.message);
    });
}

export async function syncTasksNow(userId: string): Promise<void> {
  _hasSeeded = true;
  await doPull(userId);
}
