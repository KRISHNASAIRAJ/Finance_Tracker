/**
 * Action buttons on task reminder notifications: "Mark as complete" and
 * "Snooze 30 min". Handled from the foreground response listener, the
 * cold-start replay, AND the background notification task (App.tsx) —
 * the background path is what lets Complete/Snooze work while the app
 * is backgrounded/killed without launching the UI.
 */
import { supabase } from './supabaseClient';
import { waitForHydration } from './reconcileList';
import { useTasksStore } from '../modules/tasks/store';
import {
  scheduleLocal,
  TASK_ACTION_COMPLETE,
  TASK_ACTION_SNOOZE,
  TASK_CATEGORY,
} from './notificationService';

/** The signed-in user, outside React (the auth session is persisted). */
async function currentUserId(): Promise<string | undefined> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id;
  } catch {
    return undefined;
  }
}

export async function handleTaskNotificationAction(
  actionIdentifier: string,
  data: Record<string, string> | undefined,
  notificationId?: string
): Promise<boolean> {
  if (actionIdentifier !== TASK_ACTION_COMPLETE && actionIdentifier !== TASK_ACTION_SNOOZE) {
    return false;
  }
  const taskId = data?.taskId;
  if (!taskId) return false;

  // Remove the delivered notification from the tray (best effort).
  if (notificationId) {
    try {
      const Notifications = require('expo-notifications');
      await Notifications.dismissNotificationAsync(notificationId);
    } catch (_e) { /* already dismissed */  __DEV__ && console.warn('[taskNotificationActions] suppressed error', _e); }
  }

  // Cold/background handling races AsyncStorage hydration: looking the
  // task up before the persisted store lands missed it entirely (and the
  // foreground caller then fell through to NAVIGATING to the task).
  await waitForHydration(useTasksStore as never);
  const task = useTasksStore.getState().tasks.find((t) => t.id === taskId);
  if (!task) return false;

  if (actionIdentifier === TASK_ACTION_COMPLETE) {
    // Guard the toggle: the notification only fires for open tasks, but a
    // completed task must never be un-completed by a stale action press.
    if (!task.completed) {
      useTasksStore.getState().toggleTaskCompleted(taskId, await currentUserId());
    }
    return true;
  }

  // Snooze 30 minutes: one more reminder with the same actions.
  const in30 = new Date(Date.now() + 30 * 60 * 1000);
  await scheduleLocal(
    task.name,
    task.description || 'Task due in 30 minutes',
    in30,
    'task_reminders',
    { screen: 'TaskDetail', taskId, dedupKey: `task_snooze_${taskId}_${in30.getTime()}` },
    TASK_CATEGORY
  );
  return true;
}
