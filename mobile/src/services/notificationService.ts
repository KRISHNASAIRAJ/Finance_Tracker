/**
 * notificationService — Central notification scheduling for tasks, finance goals, meals, and vehicles.
 */
import { Platform, PermissionsAndroid } from 'react-native';
import { effectiveBillAmount, cardBillNumbers, useFinanceStore } from '../modules/finance/store';
import { useTasksStore } from '../modules/tasks/store';
import { useMealStore } from '../modules/meals/store';
import { useGarageStore } from '../modules/garage/store';
import { usePersonalStore } from '../modules/personal/store';
import { isExpoGo } from '../shared/isExpoGo';
import { quoteForDate } from '../shared/dailyContent';
import { planIpoReminders } from '../modules/ipos/reminders';

function warnSuppressed(e: unknown): void {
  if (__DEV__) console.warn('[notificationService] suppressed error', e);
}

const WALLET_TARGET = 4000000;

/** Notification category + actions for the pill reminders. */
export const MEDICATION_CATEGORY = 'medication-reminder';
export const MEDICATION_ACTION_SKIP = 'medication_skip';
export const MEDICATION_ACTION_REMIND_30 = 'medication_remind_30';

/** Notification category + actions for the task reminders. */
export const TASK_CATEGORY = 'task-reminder';
export const TASK_ACTION_COMPLETE = 'task_complete';
export const TASK_ACTION_SNOOZE = 'task_snooze_30';

/** Notification category + action for the keep-in-touch digest. */
export const PEOPLE_CATEGORY = 'people-catchup';
export const PEOPLE_ACTION_CALL = 'people_call';

interface MealSlot { slot: string; hour: number; minute: number; label: string }

/**
 * Single source of truth for meal reminder slots (IST).
 * dietNotifications.ts imports this — do NOT duplicate the table.
 */
export const MEAL_SLOTS: MealSlot[] = [
  { slot: 'breakfast', hour: 9, minute: 0, label: 'Breakfast' },
  { slot: 'lunch', hour: 14, minute: 15, label: 'Lunch' },
  { slot: 'snack', hour: 18, minute: 30, label: 'Snack' },
  // Dinner moved 21:30 → 20:30 so it no longer stacks with other 21:30 pings.
  { slot: 'dinner', hour: 20, minute: 30, label: 'Dinner' },
];

function ensureIST(date: Date): Date {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const localOffsetMs = date.getTimezoneOffset() * 60 * 1000;
  if (Math.abs(localOffsetMs + istOffsetMs) > 60000) {
    return new Date(date.getTime() + istOffsetMs + localOffsetMs);
  }
  return date;
}

function istNow(): Date {
  return ensureIST(new Date());
}

/** Absolute instant for an IST wall-clock time, correct on any device TZ. */
function dateAtIST(year: number, monthIndex: number, day: number, hour: number, minute: number): Date {
  return new Date(Date.UTC(year, monthIndex, day, hour, minute, 0, 0) - 5.5 * 60 * 60 * 1000);
}

/** Stable IST calendar-day key (YYYY-MM-DD) for an absolute instant. */
export function istDayKey(date: Date): string {
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getCurrentMonthWalletLoad(): number {
  const { transactions } = useFinanceStore.getState();
  const now = istNow();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return transactions
    .filter((tx: any) =>
      (tx.category === 'Wallet Loads' || tx.category === 'Wallet Load' ||
       tx.notes?.toLowerCase().includes('wallet load') ||
       tx.notes?.toLowerCase().includes('payzapp')) &&
      new Date(tx.date) >= start
    )
    .reduce((s: number, t: any) => s + t.amount, 0);
}

function getNextThursday(): Date {
  const now = istNow();
  const day = now.getDay();
  const daysUntilThu = (4 - day + 7) % 7;
  const nextThu = new Date(now);
  nextThu.setDate(now.getDate() + (daysUntilThu === 0 ? 7 : daysUntilThu));
  nextThu.setHours(9, 0, 0, 0);
  return nextThu;
}

function formatCurrencyAmount(paise: number): string {
  return `\u20B9${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

/** Outstanding paise on a receivable — partial collections count. */
export function receivableOutstanding(rec: { amount: number; paidAmount?: number }): number {
  return Math.max(0, (rec.amount || 0) - (rec.paidAmount || 0));
}

export interface OverduePlan { key: string; at: Date; body: string }

/**
 * Pure planner for overdue lent/borrowed nudges: ONE 10 AM reminder per day
 * for at most three days, keyed by the absolute IST date. The old code armed
 * 10 AM + 8:30 PM for seven days with a relative `od_${d}` key, so every
 * rebuild produced a fresh set of "Collect …" alarms for the same debt.
 */
export function planOverdueReminders(
  rec: {
    id: string; personName: string; amount: number; paidAmount?: number;
    dueDate: string; type?: 'lent' | 'borrowed'; status?: string;
  },
  now: Date,
): OverduePlan[] {
  if (rec.status === 'paid') return [];
  const outstanding = receivableOutstanding(rec);
  if (outstanding <= 0) return [];
  const dueDate = new Date(rec.dueDate);
  if (isNaN(dueDate.getTime())) return [];
  const dueStart = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate(), 0, 0, 0);
  if (dueStart >= now) return [];

  const isLent = rec.type === 'lent';
  const leftStr = `\u20B9${(outstanding / 100).toLocaleString('en-IN')}`;
  const dueStr = dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const plans: OverduePlan[] = [];
  for (let d = 1; d <= OVERDUE_REMINDER_DAYS; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, 10, 0, 0);
    plans.push({
      key: `recv_${rec.id}_od_${istDayKey(at)}_am`,
      at,
      body: `${leftStr} ${isLent ? `still to be collected from ${rec.personName}` : `still to pay to ${rec.personName}`}. Due was ${dueStr}.`,
    });
  }
  return plans;
}

/**
 * Lent/borrowed debts get ONE nudge per day for this many days once overdue.
 * The old schedule armed 10 AM + 8:30 PM for seven days on every rebuild —
 * 14 pending alarms per unpaid record, which is the "Collect …" spam.
 */
const OVERDUE_REMINDER_DAYS = 3;

let isScheduling = false;
// Cooldown so repeated mount-time calls can't cancel-all + reschedule in a
// tight loop. Explicit change points (task save/delete, toggles) pass
// force=true to bypass it.
const RESCHEDULE_COOLDOWN_MS = 45000;

/**
 * A notification this close to firing must NOT be torn down and re-armed by a
 * reschedule pass. Android (especially OEM skins like OxygenOS) may already
 * have handed an imminent alarm to the OS — cancelling it cannot always stop
 * delivery, so re-arming the same trigger produces two notifications a minute
 * apart (e.g. one at 7:29 and one at 7:30).
 */
const IMMINENT_NOTIFICATION_MS = 2 * 60 * 1000;
/** Two DATE triggers this close apart are the same alarm (clock rounding). */
const SAME_TRIGGER_EPSILON_MS = 60 * 1000;
/** A second delivery of the same key inside this window is a duplicate pop. */
const DUPLICATE_DELIVERY_WINDOW_MS = 5 * 60 * 1000;
const recentDeliveries = new Map<string, number>();

/** Task alarms must match an exact due instant, not just a rough minute. */
const TASK_TRIGGER_EPSILON_MS = 2000;
/**
 * Inside this window Android already owns a task alarm. Never arm a second
 * copy — only remove extras, if that is even reliable.
 */
const TASK_REARM_FREEZE_MS = 10 * 60 * 1000;
/** Serialize task alarm writes; the store and the screens both reschedule. */
const taskReminderLocks = new Map<string, Promise<void>>();

/** Stable key for a task alarm — duplicate chore rows collapse to one alarm. */
export function taskAlarmKey(name: string, dueMs: number): string {
  const slug = String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 60) || 'task';
  return `taskdue_${slug}_${dueMs}`;
}

/** Recognise a task's alarm, including keys/titles left by older builds. */
export function isTaskAlarmFor(
  n: any,
  task: { id: string; name: string },
  dueMs?: number,
): boolean {
  const content = n?.content;
  if (!content) return false;
  const data = content.data ?? {};
  if (data.taskId === task.id) return true;
  if (data.dedupKey === `task_${task.id}`) return true;
  if (Number.isFinite(dueMs) && data.dedupKey === taskAlarmKey(task.name, dueMs as number)) return true;
  const title = String(content.title ?? '').trim().toLowerCase();
  return title.startsWith(`${String(task.name ?? '').trim().toLowerCase()},`);
}

/** Run task alarm writes for one chore one at a time, in call order. */
function runExclusiveForTask(key: string, job: () => Promise<void>): Promise<void> {
  const previous = taskReminderLocks.get(key) ?? Promise.resolve();
  const current = previous.then(job, job);
  taskReminderLocks.set(key, current);
  const release = () => {
    if (taskReminderLocks.get(key) === current) taskReminderLocks.delete(key);
  };
  void current.then(release, release);
  return current;
}

/**
 * Task writes kicked off by a store CRUD and by scheduleAllReminders() can run
 * back-to-back. A rebuild that snapshots while a direct write is still in
 * flight misses the alarm it is about to arm, then arms a second copy of the
 * same trigger — two notifications for one chore. Track in-flight writes and
 * make every rebuild wait for them before taking its snapshot.
 */
const pendingTaskWrites = new Set<Promise<void>>();

function trackTaskWrite(write: Promise<void>): Promise<void> {
  pendingTaskWrites.add(write);
  const clear = () => { pendingTaskWrites.delete(write); };
  void write.then(clear, clear);
  return write;
}

async function waitForPendingTaskWrites(): Promise<void> {
  // A write can schedule another write; loop until the set is truly empty.
  while (pendingTaskWrites.size > 0) {
    await Promise.allSettled([...pendingTaskWrites]);
  }
}

let lastScheduleRun = 0;
let Notifications: any = null;
let _initialized = false;
let channelsCreated = false;

/**
 * A full rebuild snapshots the alarms already on the device. scheduleLocal()
 * then REUSES an alarm whose key + fire instant still match the desired
 * schedule instead of cancelling and re-arming it — on OxygenOS a cancel of
 * an alarm already handed to the OS is unreliable, so re-arming the same
 * trigger delivers it twice. Whatever is left in the snapshot at the end of
 * the pass is stale (paid / edited / deleted item) and gets cancelled.
 */
let rebuildSnapshot: any[] | null = null;
const rebuildKept = new Set<string>();

function startRebuild(existing: any[] | null): void {
  rebuildSnapshot = existing;
  rebuildKept.clear();
}

async function finishRebuild(): Promise<void> {
  const snapshot = rebuildSnapshot;
  const kept = new Set(rebuildKept);
  rebuildSnapshot = null;
  rebuildKept.clear();
  if (!snapshot || !Notifications) return;
  for (const n of snapshot) {
    if (kept.has(scheduledId(n) as string)) continue;
    try { await cancelScheduledNotification(n); }
    catch (e) { console.warn('[notificationService] stale alarm cancel failed:', e); }
  }
}

/**
 * expo-notifications returns scheduled requests with `identifier`, not `id`.
 * Passing `undefined` to cancelScheduledNotificationAsync throws on Android
 * ("Cannot convert 'undefined' to a Kotlin type"), so stale alarms never got
 * cancelled and the 500-alarm per-app limit was quickly exhausted.
 */
function scheduledId(n: any): string | undefined {
  return n?.identifier ?? n?.id;
}

async function listScheduled() {
  return Notifications.getAllScheduledNotificationsAsync();
}

async function cancelScheduledNotification(n: any): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(scheduledId(n) as string);
}

/** Absolute fire time of an already-scheduled notification, if discoverable. */
export function scheduledTriggerTime(n: any): number | null {
  const trigger = n?.trigger;
  if (!trigger) return null; // null trigger = delivered immediately
  if (trigger.type === 'date') {
    const date = trigger.date;
    if (date instanceof Date) return date.getTime();
    if (typeof date === 'number') return date;
    if (typeof date === 'string') {
      const parsed = Date.parse(date);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  // Relative triggers don't expose their original absolute schedule time from
  // getAllScheduledNotificationsAsync(), so treat them as safe to replace.
  return null;
}

/** True when this scheduled notification is about to fire (not long overdue). */
export function isImminentScheduledNotification(n: any, nowMs: number = Date.now()): boolean {
  const time = scheduledTriggerTime(n);
  if (time === null) return false;
  const delta = time - nowMs;
  return delta <= IMMINENT_NOTIFICATION_MS && delta >= -IMMINENT_NOTIFICATION_MS;
}

export interface AlarmDedupResult {
  keepIds: string[];       // at most ONE equivalent alarm survives
  cancelIds: string[];     // every other copy, stale or duplicate, goes
  skipScheduling: boolean; // an equivalent alarm is already armed
}

/**
 * Decide what to do with the alarms already armed under one dedupKey. A rebuild
 * can inherit SEVERAL copies of the same alarm from an older build; keeping all
 * of them (as the first version of the reconcile did) just preserves the spam.
 * Rule: at most one equivalent alarm survives — never re-arm it.
 */
export function chooseAlarmsToKeep(
  entries: any[],
  dedupKey: string,
  triggerTime: number,
  nowMs: number = Date.now(),
): AlarmDedupResult {
  const matching = (entries || []).filter(
    (n) => n?.content?.data?.dedupKey === dedupKey,
  );
  if (matching.length === 0) {
    return { keepIds: [], cancelIds: [], skipScheduling: false };
  }

  const equivalent = matching.filter((n) => {
    const t = scheduledTriggerTime(n);
    return t !== null && Math.abs(t - triggerTime) <= SAME_TRIGGER_EPSILON_MS;
  });
  // An already-firing (or just-fired) copy must not be torn down either.
  const pool = equivalent.length > 0 ? equivalent : matching.filter((n) => isImminentScheduledNotification(n, nowMs));
  const keep = pool[0];
  const keepId = scheduledId(keep);

  return {
    keepIds: keepId !== undefined ? [keepId] : [],
    cancelIds: matching.filter((n) => scheduledId(n) !== keepId).map((n) => scheduledId(n) as string),
    skipScheduling: Boolean(keep),
  };
}

function ensureInit() {
  if (_initialized) return Notifications !== null;
  if (isExpoGo()) {
    console.warn('[notificationService] Blocked: running in Expo Go. Build a dev client (npx expo run:android) for notifications.');
    _initialized = true;
    return false;
  }
  _initialized = true;
  try {
    Notifications = require('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async (notification: any) => {
        // Safety net for the OEM case where Android posts a copy of an alarm
        // that was already shown: one visible pop per key per short window.
        const rawKey = notification?.request?.content?.data?.dedupKey;
        const key = typeof rawKey === 'string' ? rawKey : null;
        let show = true;
        if (key) {
          const now = Date.now();
          const last = recentDeliveries.get(key);
          if (last !== undefined && now - last < DUPLICATE_DELIVERY_WINDOW_MS) {
            show = false;
          } else {
            recentDeliveries.set(key, now);
            if (recentDeliveries.size > 100) {
              for (const [k, at] of recentDeliveries) {
                if (now - at >= DUPLICATE_DELIVERY_WINDOW_MS) recentDeliveries.delete(k);
              }
            }
          }
        }
        return {
          shouldShowAlert: show,
          shouldPlaySound: show,
          shouldSetBadge: false,
          shouldShowBanner: show,
          shouldShowList: show,
        };
      },
    });
    setupChannels();
    return true;
  } catch (e) {
    console.warn('[notificationService] Init failed:', e);
    Notifications = null;
    return false;
  }
}

async function setupChannels() {
  if (channelsCreated || Platform.OS !== 'android' || !Notifications) return;
  try {
    const channels = [
      { id: 'task_reminders', name: 'Task Reminders', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 250, 250] },
      { id: 'portfolio', name: 'Portfolio Updates', importance: Notifications.AndroidImportance.DEFAULT, sound: 'default' },
      { id: 'bills_due', name: 'Bills & Due Dates', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 250, 250] },
      { id: 'diet-reminders', name: 'Diet Reminders', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 250, 250, 250], sound: 'default' },
      { id: 'sleep-reminders', name: 'Sleep Reminders', importance: Notifications.AndroidImportance.DEFAULT, sound: 'default' },
      { id: 'morning-brief', name: 'Morning Brief', importance: Notifications.AndroidImportance.DEFAULT, sound: 'default' },
      { id: 'offers', name: 'Offers & Coupons', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 250, 250] },
      { id: 'medication-reminders', name: 'Pill Reminders', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 250, 250] },
      { id: 'people_digest', name: 'Keep in Touch', importance: Notifications.AndroidImportance.DEFAULT, sound: 'default' },
      { id: 'ipo_reminders', name: 'IPO Reminders', importance: Notifications.AndroidImportance.HIGH, sound: 'default', vibrationPattern: [0, 250, 250, 250] },
    ];
    for (const ch of channels) {
      await Notifications.setNotificationChannelAsync(ch.id, ch);
    }
    // Notification categories give the medication reminders their action
    // buttons (Skip / Remind in 30 min) in the notification panel.
    if (typeof Notifications.setNotificationCategoryAsync === 'function') {
      await Notifications.setNotificationCategoryAsync(MEDICATION_CATEGORY, [
        { identifier: MEDICATION_ACTION_SKIP, buttonTitle: 'Skip', options: { destructive: true } },
        { identifier: MEDICATION_ACTION_REMIND_30, buttonTitle: 'Remind in 30 min' },
      ]);
      // Task reminders: expanding the notification shows these two actions.
      // opensAppToForeground:false — pressing Complete/Snooze must NEVER
      // launch the app (the response goes to the background task instead);
      // without it Android foregrounds Meridian on the action tap.
      await Notifications.setNotificationCategoryAsync(TASK_CATEGORY, [
        { identifier: TASK_ACTION_COMPLETE, buttonTitle: 'Mark as complete', options: { opensAppToForeground: false } },
        { identifier: TASK_ACTION_SNOOZE, buttonTitle: 'Snooze 30 min', options: { opensAppToForeground: false } },
      ]);
      // Keep in touch: expanding the digest offers a Call button for the
      // person it names (armed only when exactly one due person has a phone).
      await Notifications.setNotificationCategoryAsync(PEOPLE_CATEGORY, [
        { identifier: PEOPLE_ACTION_CALL, buttonTitle: 'Call' },
      ]);
    }
    channelsCreated = true;
  } catch (e) { console.warn('[notificationService] Channel setup failed:', e); }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!ensureInit()) return false;

  if (Platform.OS === 'android' && Platform.Version >= 33) {
    try {
      const result = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS');
      if (result !== 'granted') {
        console.warn('[notificationService] Android POST_NOTIFICATIONS denied:', result);
      }
    } catch (e) { console.warn('[notificationService] POST_NOTIFICATIONS request failed:', e); }
  }

  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch (e) { console.warn('[notificationService] Permission request failed:', e); return false; }
}

export async function scheduleLocal(
  title: string,
  body: string,
  triggerDate: Date,
  channelId: string = 'bills_due',
  data?: Record<string, string>,
  categoryIdentifier?: string,
) {
  if (!ensureInit()) return;
  // triggerDate is an absolute instant — compare with the real clock, not the
  // IST-shifted wall-clock helper used to build calendar times.
  if (triggerDate.getTime() <= Date.now()) {
    console.warn('[notificationService] Skipping past trigger:', title, triggerDate.toISOString());
    return;
  }

  try {
    // One armed alarm per dedupKey. Reuse an identical alarm instead of
    // re-arming it (OEM skins deliver both), and cancel any EXTRA copies left
    // behind by older builds rather than keeping the whole stack alive.
    const dedupKey = data?.dedupKey;
    if (dedupKey) {
      try {
        const source = rebuildSnapshot ?? await listScheduled();
        const decision = chooseAlarmsToKeep(source, dedupKey, triggerDate.getTime());
        for (const id of decision.cancelIds) {
          try { await Notifications.cancelScheduledNotificationAsync(id); }
          catch (e) { console.warn('[notificationService] duplicate alarm cancel failed:', e); }
        }
        if (rebuildSnapshot) {
          for (const id of decision.keepIds) rebuildKept.add(id);
        }
        if (decision.skipScheduling) return;
      } catch (e) { console.warn('[notificationService] dedup scan failed:', e); }
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        vibrate: [0, 250, 250, 250],
        priority: Notifications.AndroidNotificationPriority.HIGH,
        channelId,
        data: data || {},
        ...(categoryIdentifier ? { categoryIdentifier } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });
  } catch (e) { console.warn('[notificationService] scheduleLocal failed:', title, e); }
}

/**
 * Fire a notification immediately (used for live portfolio day-change updates).
 * Dedupes on `dedupKey` so repeated refreshes never stack duplicates.
 */
export async function scheduleImmediate(
  title: string,
  body: string,
  channelId: string = 'portfolio',
  data?: Record<string, string>,
) {
  if (!ensureInit()) return;
  try {
    const dedupKey = data?.dedupKey ?? `imm_${title}_${new Date().toISOString().slice(0, 13)}`;
    try {
      const existing = await listScheduled();
      for (const n of existing) {
        if (n?.content?.data?.dedupKey === dedupKey) {
          await cancelScheduledNotification(n);
        }
      }
    } catch (e) { /* dedup scan is best-effort */  warnSuppressed(e); }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        channelId,
        data: { ...(data || {}), dedupKey },
      },
      trigger: null,
    });
  } catch (e) { console.warn('[notificationService] scheduleImmediate failed:', title, e); }
}

/**
 * Cancel any scheduled notification that carries this dedupKey.
 * Best-effort; never throws.
 */
export async function cancelNotificationByDedupKey(dedupKey: string): Promise<void> {
  // During a rebuild the final reconciliation pass is the ONLY place that
  // cancels alarms. Helpers such as scheduleTaskReminder() must not tear down
  // one we have just decided to keep.
  if (rebuildSnapshot) return;
  if (!dedupKey || !ensureInit() || !Notifications) return;
  try {
    const existing = await listScheduled();
    for (const n of existing) {
      if (n?.content?.data?.dedupKey === dedupKey) {
        await cancelScheduledNotification(n);
      }
    }
  } catch (e) { console.warn('[notificationService] cancel by dedupKey failed:', dedupKey, e); }
}

/**
 * Dismiss already-posted notifications (the ones sitting in the phone's
 * notification panel) matching a predicate over their payload data.
 * Scheduled-alarm cancellation alone leaves the posted copy behind — a
 * resolved task must clear BOTH. Best-effort; never throws.
 */
async function dismissPresentedNotifications(predicate: (data: any) => boolean): Promise<void> {
  if (!ensureInit() || !Notifications) return;
  if (
    typeof Notifications.getAllPresentedNotificationsAsync !== 'function' ||
    typeof Notifications.dismissNotificationAsync !== 'function'
  ) {
    return;
  }
  try {
    const presented = await Notifications.getAllPresentedNotificationsAsync();
    if (!Array.isArray(presented)) return;
    for (const n of presented) {
      const data = n?.content?.data ?? {};
      if (!predicate(data)) continue;
      const nid = scheduledId(n);
      if (nid) {
        try { await Notifications.dismissNotificationAsync(nid); } catch (e) { /* already gone */  warnSuppressed(e); }
      }
    }
  } catch (e) {
    /* panel state unavailable — nothing to clear */
    warnSuppressed(e);
  }
}

/** Dismiss every posted notification carrying this dedupKey. */
export async function dismissPresentedByDedupKey(dedupKey: string): Promise<void> {
  if (!dedupKey) return;
  await dismissPresentedNotifications((data) => data?.dedupKey === dedupKey);
}

/** Dismiss one posted notification by its request identifier (panel tap). */
export async function dismissNotificationByIdentifier(identifier?: string | null): Promise<void> {
  if (!identifier || !ensureInit() || !Notifications) return;
  if (typeof Notifications.dismissNotificationAsync !== 'function') return;
  try {
    await Notifications.dismissNotificationAsync(identifier);
  } catch (e) {
    /* already dismissed by the system on tap */
    warnSuppressed(e);
  }
}

/** Cancel every due/overdue alarm for one lent-borrowed record. */
export async function cancelReceivableReminders(id: string): Promise<void> {
  if (!id) return;
  if (!ensureInit() || !Notifications) return;
  try {
    const existing = await listScheduled();
    for (const n of existing) {
      const key = n?.content?.data?.dedupKey;
      if (typeof key === 'string' && key.startsWith(`recv_${id}_`)) {
        await cancelScheduledNotification(n);
      }
    }
  } catch (e) { console.warn('[notificationService] receivable cancel failed:', id, e); }
}

/**
 * Cancel every alarm for a task: current stable key, the old id key, and
 * legacy alarms that only carried a taskId or the old title.
 */
export async function cancelTaskReminder(
  task: string | { id: string; name: string; dueDate?: string },
): Promise<void> {
  const id = typeof task === 'string' ? task : task.id;
  const stableKey = typeof task === 'string' || !task.dueDate
    ? ''
    : taskAlarmKey(task.name, new Date(task.dueDate).getTime());

  // Resolved/deleted task: also clear the copy already posted in the
  // notification panel (scheduled-alarm cancellation alone leaves it there).
  // This runs even during a rebuild — it never touches scheduled alarms.
  await dismissPresentedNotifications(
    (data) => data?.taskId === id || data?.dedupKey === `task_${id}` || (!!stableKey && data?.dedupKey === stableKey),
  );

  if (rebuildSnapshot) return; // the reconciliation pass owns cancellations

  await runExclusiveForTask(`cancel_${id}`, async () => {
    if (!ensureInit() || !Notifications) return;
    let existing: any[] = [];
    try {
      const listed = await listScheduled();
      if (Array.isArray(listed)) existing = listed;
    } catch { return; }
    for (const n of existing) {
      const data = n?.content?.data ?? {};
      if (data.taskId !== id && data.dedupKey !== `task_${id}` && data.dedupKey !== stableKey) continue;
      try { await cancelScheduledNotification(n); }
      catch (e) { console.warn('[notificationService] task cancel failed:', e); }
    }
  });
}

/**
 * Keep exactly ONE due-time alarm for a chore — even when several task rows
 * share a name and due time, and even when older builds left alarms with
 * different keys. Inside the re-arm freeze window we only remove extras.
 */
export async function scheduleTaskReminder(task: {
  id: string;
  name: string;
  description?: string;
  dueDate: string;
  completed?: boolean;
}): Promise<void> {
  if (!task) return;
  const dueMs = new Date(task.dueDate).getTime();
  if (!Number.isFinite(dueMs)) return;
  const key = taskAlarmKey(task.name, dueMs);

  await trackTaskWrite(runExclusiveForTask(key, async () => {
    if (!ensureInit() || !Notifications) return;
    const isOpen = !task.completed && dueMs > Date.now();
    const existing = rebuildSnapshot
      ? (rebuildSnapshot || [])
      : await (async () => {
          try {
            const listed = await listScheduled();
            return Array.isArray(listed) ? listed : [];
          } catch { return []; }
        })();

    const mine = existing.filter((n) => isTaskAlarmFor(n, task, dueMs));
    const cancel = async (n: any) => {
      if (rebuildSnapshot) return; // reconciler will drop unkept alarms
      try { await cancelScheduledNotification(n); }
      catch (e) { console.warn('[notificationService] task dedup cancel failed:', e); }
    };

    if (!isOpen) {
      for (const n of mine) await cancel(n);
      return;
    }

    const sameDue = mine.filter((n) => {
      const fireAt = scheduledTriggerTime(n);
      return fireAt !== null && Math.abs(fireAt - dueMs) <= TASK_TRIGGER_EPSILON_MS;
    });

    if (rebuildSnapshot) {
      if (sameDue.length > 0) {
        const keepId = scheduledId(sameDue[0]);
        if (keepId) rebuildKept.add(keepId);
        return; // no re-arm at all; extras are dropped by finishRebuild()
      }
      if (dueMs - Date.now() <= TASK_REARM_FREEZE_MS && mine.length > 0) {
        // Imminent alarms are never cancelled + re-armed (OEM double pop), but
        // that must not preserve a whole stack of copies. Keep exactly one.
        const keepId = scheduledId(mine[0]);
        if (keepId) rebuildKept.add(keepId);
        return;
      }
    } else {
      if (sameDue.length > 0) {
        let kept = false;
        for (const n of mine) {
          if (!kept && sameDue.includes(n)) { kept = true; continue; }
          await cancel(n);
        }
        return;
      }
      if (dueMs - Date.now() <= TASK_REARM_FREEZE_MS && mine.length > 0) {
        for (const n of mine.slice(1)) await cancel(n);
        return;
      }
      for (const n of mine) await cancel(n);
    }

    const dueDate = new Date(dueMs);
    const dueStr = dueDate.toLocaleDateString('en-IN', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
    });
    const dueTimeStr = dueDate.toLocaleTimeString('en-IN', {
      hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
    });

    await scheduleLocal(
      `${task.name}, ${dueStr} ${dueTimeStr}`,
      task.description || 'Task due now',
      dueDate,
      'task_reminders',
      { screen: 'TaskDetail', taskId: task.id, dedupKey: key },
      TASK_CATEGORY
    );
  }));
}

/**
 * Offers expiring soon — remind 3 days and 2 days before the expiry date at
 * 6:00 PM IST. Cancels every previously scheduled offer reminder first so
 * edits and deletes never leave stale ones behind (offer reminders are a pure
 * derivation of current offer state). Safe to call from the offers store on
 * every CRUD, and from scheduleAllReminders() on app launch.
 */
export async function refreshOfferReminders(): Promise<void> {
  if (!ensureInit() || !Notifications) return;

  if (!rebuildSnapshot) {
    try {
      const existing = await listScheduled();
      for (const n of existing) {
        const key = n?.content?.data?.dedupKey;
        if (typeof key === 'string' && key.startsWith('offer_')) {
          await cancelScheduledNotification(n);
        }
      }
    } catch (e) { console.warn('[notificationService] offer cancel failed:', e); }
  }

  try {
    const { useOffersStore } = require('../modules/offers/store');
    const offers = (useOffersStore.getState().offers || []) as Array<{
      id: string; title: string; merchant?: string; couponCode?: string;
      discountValue?: string; expiresOn: string;
    }>;
    const now = istNow();
    for (const offer of offers) {
      if (!offer?.expiresOn || !/^\d{4}-\d{2}-\d{2}$/.test(offer.expiresOn)) continue;
      const [yy, mm, dd] = offer.expiresOn.split('-').map(Number);
      const expiry = new Date(yy, mm - 1, dd);
      if (isNaN(expiry.getTime())) continue;
      for (const daysBefore of [3, 2]) {
        const at = new Date(yy, mm - 1, dd - daysBefore, 18, 0, 0, 0);
        if (at <= now) continue;
        const dateKey = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
        const label = offer.merchant ? `${offer.title} (${offer.merchant})` : offer.title;
        const extras = [
          offer.discountValue || null,
          offer.couponCode ? `code ${offer.couponCode}` : null,
        ].filter(Boolean).join(' · ');
        await scheduleLocal(
          `\u{1F3F7}\u{FE0F} ${label} expires in ${daysBefore} days`,
          `${extras ? extras + ' · ' : ''}Use it before ${expiry.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`,
          at,
          'offers',
          { screen: 'Offers', dedupKey: `offer_${offer.id}_${dateKey}` }
        );
      }
    }
  } catch (e) { console.warn('[notificationService] offer reminders failed:', e); }
}

/**
 * IPO reminders for mainboard issues (one lot per application):
 *  - no decision yet → opening day 9 AM, last day 8 AM and 1 PM
 *  - applied         → 1 AM the day after the allotment date
 *  - not interested  → nothing
 * Re-derived from the cached calendar + decisions on every rebuild or change,
 * so extended dates and changed decisions never leave stale alarms behind.
 */
export async function refreshIpoReminders(): Promise<void> {
  if (!ensureInit() || !Notifications) return;

  if (!rebuildSnapshot) {
    try {
      const existing = await listScheduled();
      for (const n of existing) {
        const key = n?.content?.data?.dedupKey;
        if (typeof key === 'string' && key.startsWith('ipo_')) {
          await cancelScheduledNotification(n);
        }
      }
    } catch (e) { console.warn('[notificationService] IPO cancel failed:', e); }
  }

  try {
    const { useIpoStore } = require('../modules/ipos/store');
    const { feed, decisions, market } = useIpoStore.getState();
    const now = new Date();
    for (const ipo of feed) {
      // The decision is keyed by the feed id, which can change when the
      // exchange re-lists an issue: fall back to the name so "not interested"
      // is never lost and its closing-date reminders stay off.
      const decision =
        decisions[ipo.id] ??
        Object.values(decisions).find(
          (d: any) => d?.name?.trim().toLowerCase() === ipo.name.trim().toLowerCase(),
        );
      for (const plan of planIpoReminders(ipo, decision as any, now, market?.[ipo.id])) {
        await scheduleLocal(
          plan.title,
          plan.body,
          plan.at,
          'ipo_reminders',
          { screen: 'IpoTracker', ipoId: ipo.id, dedupKey: plan.key },
        );
      }
    }
  } catch (e) { console.warn('[notificationService] IPO reminders failed:', e); }
}

/**
 * The daily "keep in touch" digest.
 *
 * ONE notification at 10:00 AM listing everyone who is due that day — the
 * people you want to stay in touch with (weekly / monthly / every 45 days /
 * every N days). It is re-armed whenever the list changes and by
 * scheduleAllReminders() on every app open.
 */
export async function schedulePeopleDigest(): Promise<void> {
  if (!ensureInit() || !Notifications) return;
  try {
    const { usePeopleStore } = require('../modules/people/store');
    const due = (usePeopleStore.getState().getDue?.(new Date()) || []) as Array<{ name: string; phone?: string }>;

    // Cancel the previous digest (today's or tomorrow's). During a rebuild
    // the reconciliation pass owns cancellations, so leave it untouched.
    if (!rebuildSnapshot) {
      try {
        const existing = await listScheduled();
        for (const n of existing) {
          const key = n?.content?.data?.dedupKey;
          if (typeof key === 'string' && key.startsWith('people_digest_')) {
            await cancelScheduledNotification(n);
          }
        }
      } catch (e) { console.warn('[notificationService] people digest cancel failed:', e); }
    }

    if (due.length === 0) return;

    const now = istNow();
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0, 0);
    if (at <= now) at.setDate(at.getDate() + 1);
    const dateKey = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    const names = due.slice(0, 5).map((p) => p.name).join(', ');
    const more = due.length > 5 ? ` +${due.length - 5} more` : '';
    const title = due.length === 1 ? 'Time to catch up' : `${due.length} people to catch up with`;
    const body = `${names}${more}`;

    // A Call action only makes sense for ONE person; with several due the
    // tap opens the list where every phone number is one tap away.
    const callable = due.length === 1 ? due[0].phone?.trim() : '';
    await scheduleLocal(
      title,
      body,
      at,
      'people_digest',
      {
        dedupKey: `people_digest_${dateKey}`,
        url: 'meridian://people',
        screen: 'People',
        ...(callable ? { phone: callable } : {}),
      },
      callable ? PEOPLE_CATEGORY : undefined,
    );
  } catch (e) {
    console.warn('[notificationService] people digest failed:', e);
  }
}

export async function scheduleAllReminders(force = false) {
  if (isScheduling) return;
  if (!force && Date.now() - lastScheduleRun < RESCHEDULE_COOLDOWN_MS) {
    console.warn('[notificationService] scheduleAllReminders: cooldown active, skipping');
    return;
  }
  isScheduling = true;
  try {
    // A task created just before this call already kicked off a direct alarm
    // write (syncTaskReminder). Let it land first so the snapshot below sees
    // it and reuses it instead of arming a second copy.
    await waitForPendingTaskWrites();
    if (!ensureInit()) {
      console.warn('[notificationService] scheduleAllReminders: ensureInit failed. isExpoGo:', isExpoGo());
      return;
    }
    const granted = await requestNotificationPermission();
    if (!granted) {
      console.warn('[notificationService] scheduleAllReminders: permission not granted');
      return;
    }

    if (!Notifications) return;
    console.warn('[notificationService] Rebuilding scheduled notifications...');
    let existing: any[] | null = null;
    try {
      const listed = await listScheduled();
      if (Array.isArray(listed)) existing = listed;
    } catch (e) { console.warn('[notificationService] scheduled scan failed:', e); }

    if (existing === null) {
      // Can't enumerate — fall back to the legacy cancel-all.
      try {
        await Notifications.cancelAllScheduledNotificationsAsync();
      } catch (e) { console.warn('[notificationService] cancelAll failed (continuing):', e); }
      startRebuild([]);
    } else {
      // Snapshot once, then let each scheduleLocal() call reuse an identical
      // alarm. Only genuinely stale alarms are cancelled at the end of the
      // pass — never cancel + re-arm the SAME trigger (double pop on OEM).
      startRebuild(existing);
    }

    // Meal reminders — ONE per slot per day, only for slots not yet logged today.
    // No recurring daily triggers (that caused notification spam).
    // Gated by the user's Meal Logger toggle (mealRemindersEnabled).
    const nowIst = istNow();
    const todayKey = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}-${String(nowIst.getDate()).padStart(2, '0')}`;
    const mealRemindersOn = useMealStore.getState().mealRemindersEnabled !== false;
    const { entries: mealEntries } = useMealStore.getState();
    const loggedMealTypes = new Set(
      (mealEntries || [])
        .filter((e: any) => e.date.slice(0, 10) === todayKey)
        .map((e: any) => e.mealType)
    );
    for (const { slot, hour, minute, label } of MEAL_SLOTS) {
      if (!mealRemindersOn) break;
      if (loggedMealTypes.has(slot)) continue;
      const triggerTime = new Date(nowIst.getFullYear(), nowIst.getMonth(), nowIst.getDate(), hour, minute, 0);
      if (triggerTime <= nowIst) continue;
      await scheduleLocal(
        `${label} Time`,
        `Time to log your ${slot === 'lunch' ? 'lunch' : slot} meal!`,
        triggerTime,
        'diet-reminders',
        { screen: 'MealLogger', slot, dedupKey: `meal_${todayKey}_${slot}` }
      );
    }

    const { cards, receivables, fixedExpenses } = useFinanceStore.getState();
    const { tasks } = useTasksStore.getState();

    // Fixed-expense due reminders — unpaid obligations get a nudge at 9 AM
    // on their due date (rent/electricity/SIPs due 1st, Emergency Fund SIP
    // due on the last day of the month).
    const currentMonthKey = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}`;
    for (const fx of (fixedExpenses || [])) {
      if (fx.lastPaidMonth === currentMonthKey) continue;
      const fxDue = new Date(fx.dueDate);
      if (isNaN(fxDue.getTime())) continue;
      const fxDueStart = new Date(fxDue.getFullYear(), fxDue.getMonth(), fxDue.getDate(), 9, 0, 0);
      if (fxDueStart <= nowIst) continue;
      const fxAmount = `\u20B9${(fx.amount / 100).toLocaleString('en-IN')}`;
      await scheduleLocal(
        `\u{1F4B0} ${fx.name} Due Today`,
        `${fxAmount} due today${fx.name.toLowerCase().includes('emergency') ? ' — SIP into Kite (Zerodha)' : ''}.`,
        fxDueStart,
        'bills_due',
        { screen: 'FixedExpenses', dedupKey: `fx_${fx.id}_${fxDueStart.toISOString().slice(0, 10)}` }
      );
    }

    // Credit card bill reminders
    for (const card of (cards || [])) {
      const billAmt = effectiveBillAmount(card);
      const billLeft = cardBillNumbers(card).left;
      if (billLeft <= 0) continue;

      const dueDate = new Date(card.dueDate);
      const dueDateStart = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate(), 9, 0, 0);
      const now = istNow();
      const cardName = card.name;
      const billStr = `\u20B9${(billAmt / 100).toLocaleString('en-IN')}`;
      const leftStr = `\u20B9${(billLeft / 100).toLocaleString('en-IN')}`;

      // 2 days before due
      const remind2d = new Date(dueDateStart.getTime() - 2 * 86400000);
      if (remind2d > now) {
        await scheduleLocal(
          `\u{1F4B3} ${cardName} Bill Due`,
          `${billStr} due on ${dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Pay now to avoid late fees.`,
          remind2d,
          'bills_due',
          { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_due2d_${dueDateStart.toISOString().slice(0, 10)}` }
        );
      }

      // On due date
      const onDue = new Date(dueDateStart);
      if (onDue > now) {
        await scheduleLocal(
          `\u{1F4B3} ${cardName} Bill Due Today`,
          `${billStr} is due today. Pay now to avoid late charges.`,
          onDue,
          'bills_due',
          { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_due_${dueDateStart.toISOString().slice(0, 10)}` }
        );
      }

      // Overdue: one reminder EVERY DAY at 10:00 IST until the bill is paid.
      // Only the next 14 days are armed (OS alarm budget); each app open
      // rebuilds the pass and extends them while the bill stays unpaid, and
      // paying the bill stops re-arming them (the rebuild cancels the rest).
      if (dueDateStart < now) {
        const horizon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0);
        for (let day = 0; day < 14; day++) {
          const at = new Date(horizon.getTime() + day * 86400000);
          if (at <= now) continue;
          const dayKey = at.toISOString().slice(0, 10);
          await scheduleLocal(
            `\u23F0 ${cardName} Bill Overdue`,
            `${leftStr} still pending. Due was ${dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`,
            at,
            'bills_due',
            { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_overdue_daily_${dayKey}` }
          );
        }
      }
    }

    // Credit card annual maintenance charge (AMC) reminders — 30 days before,
    // 7 days before, and on the due date (LTF cards get no reminder).
    for (const card of (cards || [])) {
      const amc = card.annualCharge ?? 0;
      if (amc <= 0 || card.isLtf || !card.annualChargeDate) continue;
      const acDate = new Date(card.annualChargeDate);
      if (isNaN(acDate.getTime())) continue;

      const now = istNow();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      // Compute the next occurrence of this month+day
      const nextAc = new Date(now.getFullYear(), acDate.getMonth(), acDate.getDate(), 9, 0, 0);
      if (nextAc < todayStart) {
        nextAc.setFullYear(now.getFullYear() + 1);
      }

      const cardName = card.name;
      const amcStr = `\u20B9${(amc / 100).toLocaleString('en-IN')}`;
      const dueStr = acDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

      const remind30d = new Date(nextAc.getTime() - 30 * 86400000);
      if (remind30d > now) {
        await scheduleLocal(
          `\u{1F4B3} ${cardName} AMC Due in 1 Month`,
          `${amcStr} annual charges due on ${dueStr}. Start getting ready!`,
          remind30d,
          'bills_due',
          { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_amc30d_${nextAc.getFullYear()}` }
        );
      }

      const remind7d = new Date(nextAc.getTime() - 7 * 86400000);
      if (remind7d > now) {
        await scheduleLocal(
          `\u{1F4B3} ${cardName} AMC Due Soon`,
          `${amcStr} annual charges due on ${dueStr} (in 1 week).`,
          remind7d,
          'bills_due',
          { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_amc7d_${nextAc.getFullYear()}` }
        );
      }

      if (nextAc > now) {
        await scheduleLocal(
          `\u{1F4B3} ${cardName} AMC Due Today`,
          `${amcStr} annual charges due today (${dueStr}).`,
          nextAc,
          'bills_due',
          { screen: 'CreditCardDetail', cardId: card.id, dedupKey: `card_${card.id}_amc_${nextAc.getFullYear()}` }
        );
      }
    }

    // Lent/Borrowed reminders — at 10 AM and 8:30 PM on the due date, then a
    // single 10 AM nudge a day for three days once overdue.
    for (const rec of (receivables || [])) {
      if (rec.status === 'paid') continue;
      const dueDate = new Date(rec.dueDate);
      const now = istNow();
      const isLent = rec.type === 'lent';
      const personName = rec.personName;
      // Always quote what is still outstanding, not the original amount.
      const outstanding = receivableOutstanding(rec);
      if (outstanding <= 0) continue;
      const amountStr = `\u20B9${(outstanding / 100).toLocaleString('en-IN')}`;

      const tenAm = new Date(dueDate);
      tenAm.setHours(10, 0, 0, 0);
      if (tenAm > now) {
        await scheduleLocal(
          `${isLent ? 'Collect' : 'Pay'} ${personName}`,
          `${amountStr} ${isLent ? 'to be collected' : 'to pay back'}`,
          tenAm,
          'bills_due',
          { screen: 'LentBorrowed', dedupKey: `recv_${rec.id}_due_${istDayKey(tenAm)}_am` }
        );
      }

      const eightThirtyPm = new Date(dueDate);
      eightThirtyPm.setHours(20, 30, 0, 0);
      if (eightThirtyPm > now) {
        await scheduleLocal(
          `${isLent ? 'Collect' : 'Pay'} ${personName}`,
          `${amountStr} ${isLent ? 'to be collected' : 'to pay back'}`,
          eightThirtyPm,
          'bills_due',
          { screen: 'LentBorrowed', dedupKey: `recv_${rec.id}_due_${istDayKey(eightThirtyPm)}_pm` }
        );
      }

      // Overdue: three dated nudges, never a second 8:30 PM copy.
      for (const plan of planOverdueReminders(rec, now)) {
        await scheduleLocal(
          `\u23F0 ${isLent ? 'Collect' : 'Pay'} ${personName}`,
          plan.body,
          plan.at,
          'bills_due',
          { screen: 'LentBorrowed', dedupKey: plan.key }
        );
      }
    }

    // Payzapp wallet Thursday reminder — only if load < 40K
    const currentLoad = getCurrentMonthWalletLoad();
    if (currentLoad < WALLET_TARGET) {
      const nextThu = getNextThursday();
      const completed = formatCurrencyAmount(currentLoad);
      const left = formatCurrencyAmount(WALLET_TARGET - currentLoad);
      if (nextThu > istNow()) {
        await scheduleLocal(
          '\u{1F4B0} Payzapp Wallet Incomplete',
          `${completed} loaded. ${left} left to reach \u20B940K target this month. Load via HDFC Millennia debit for 1% cashback.`,
          nextThu,
          'bills_due',
          { screen: 'PayzappWallet', dedupKey: `wallet_thu_${nextThu.toISOString().slice(0, 10)}` }
        );
      }
    }

    // Buy List / Grocery List date reminders — ONE 9 AM nudge on the item's
    // date (incomplete items only, next 60 days max — no spam).
    const { buyListItems, groceryItems } = usePersonalStore.getState();
    const listEntities: Array<{ entity: 'buy_list_items' | 'grocery_items'; items: Array<{ id: string; name: string; itemDate: string | null; completed: boolean; quantity?: string }> }> = [
      { entity: 'buy_list_items', items: buyListItems || [] },
      { entity: 'grocery_items', items: groceryItems || [] },
    ];
    for (const { entity, items } of listEntities) {
      for (const item of items) {
        if (item.completed || !item.itemDate) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.itemDate)) continue;
        const itemDay = new Date(item.itemDate + 'T00:00:00');
        if (isNaN(itemDay.getTime())) continue;
        // Cap: only schedule for dates within the next 60 days
        const nowIst = istNow();
        const daysAhead = Math.ceil((itemDay.getTime() - nowIst.getTime()) / 86400000);
        if (daysAhead < 0 || daysAhead > 60) continue;
        const trigger = new Date(itemDay.getFullYear(), itemDay.getMonth(), itemDay.getDate(), 9, 0, 0);
        if (trigger <= nowIst) continue;
        const label = entity === 'grocery_items' ? 'Grocery' : 'Buy List';
        const qty = 'quantity' in item && item.quantity ? ` (${item.quantity})` : '';
        await scheduleLocal(
          `${label}: ${item.name}`,
          `On your ${label.toLowerCase()} list for today${qty}. Time to get it!`,
          trigger,
          'bills_due',
          { screen: entity === 'grocery_items' ? 'GroceryList' : 'BuyList', dedupKey: `${entity}_${item.id}_${item.itemDate}` }
        );
      }
    }

    // Routine Essentials reminders — ONE alarm per item at its chosen
    // date/time (default 9:00 AM). Finished items never alarm; an overdue
    // (or due-today-but-time-passed) item re-nudges once the next morning.
    // The dedupKey carries the item's reminder date, so rebuilds and edits
    // never stack duplicates.
    try {
      const routineItems = (usePersonalStore.getState() as any).routineEssentials || [];
      const nowR = istNow();
      for (const item of routineItems) {
        if (!item || item.status === 'Finished' || !item.reminderDate) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.reminderDate)) continue;
        const itemDay = new Date(item.reminderDate + 'T00:00:00');
        if (isNaN(itemDay.getTime())) continue;
        const [hhRaw, mmRaw] = String(item.reminderTime || '09:00').split(':').map(Number);
        const hh = Number.isFinite(hhRaw) ? hhRaw : 9;
        const mm = Number.isFinite(mmRaw) ? mmRaw : 0;
        const trigger = new Date(itemDay.getFullYear(), itemDay.getMonth(), itemDay.getDate(), hh, mm, 0);
        const daysAhead = Math.ceil((itemDay.getTime() - nowR.getTime()) / 86400000);
        let at = trigger;
        if (trigger <= nowR) {
          if (daysAhead < -30) continue; // long overdue — stop nagging daily
          at = new Date(nowR.getFullYear(), nowR.getMonth(), nowR.getDate() + 1, hh, mm, 0);
        } else if (daysAhead > 90) {
          continue;
        }
        await scheduleLocal(
          item.name,
          'Due today. Tap to mark purchased.',
          at,
          'bills_due',
          {
            screen: 'RoutineEssentials',
            essentialId: item.id,
            dedupKey: `routine_essential_${item.id}_${item.reminderDate}`,
          }
        );
      }
    } catch (e) {
      /* best-effort — reminders must never break the rebuild */
      warnSuppressed(e);
    }

    // Task reminders — one alarm per chore. Duplicate task rows with the
    // same name and due time must never stack identical notifications.
    const seenTaskAlarms = new Set<string>();
    for (const task of (tasks || [])) {
      const dueMs = new Date(task?.dueDate).getTime();
      if (!Number.isFinite(dueMs)) continue;
      const key = taskAlarmKey(task.name, dueMs);
      if (seenTaskAlarms.has(key)) continue;
      seenTaskAlarms.add(key);
      await scheduleTaskReminder(task);
    }

    // Sleep bedtime reminder — nightly at the user's configured time
    // (Sleep Tracker settings). Default 23:00 IST when unset; off when null.
    try {
      const { useSleepStore } = require('../modules/sleep/store');
      const { reminderTime } = useSleepStore.getState();
      if (reminderTime) {
        const t = istNow();
        const triggerTime = new Date(
          t.getFullYear(), t.getMonth(), t.getDate(),
          reminderTime.hour, reminderTime.minute, 0, 0
        );
        // If today's time already passed, schedule for tomorrow night.
        if (triggerTime <= t) triggerTime.setDate(triggerTime.getDate() + 1);
        await scheduleLocal(
          '\u{1F319} Bedtime',
          'Time to wind down — tap "Going to bed" in Sleep Tracker.',
          triggerTime,
          'sleep-reminders',
          { screen: 'SleepTracker', dedupKey: `bedtime_${triggerTime.toISOString().slice(0, 10)}` }
        );
      }
    } catch (e) { console.warn('[notificationService] sleep reminder failed:', e); }

    // Weekly review — next Sunday at 9:00 AM: the week at a glance, deep
    // link into the Weekly review screen.
    try {
      const t0 = istNow();
      for (let d = 0; d <= 7; d++) {
        const sunday = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + d, 9, 0, 0, 0);
        if (sunday <= t0) continue;
        if (sunday.getDay() !== 0) continue;
        await scheduleLocal(
          '\u{1F9ED} Weekly review',
          'Your week at a glance — score, wins and next week\u2019s focus.',
          sunday,
          'morning-brief',
          { screen: 'WeeklyReview', dedupKey: `weekly_review_${sunday.toISOString().slice(0, 10)}` }
        );
        break;
      }
    } catch (e) { console.warn('[notificationService] weekly review failed:', e); }

    // Morning brief — 7:30 AM IST daily for the next 7 days: today's quote +
    // a nudge to open Home (habit progress). Deep-links to the Home tab.
    // (Retimed from 9:00 so it no longer lands with the 9:00 breakfast ping.)
    try {
      const realNow = new Date();
      const istWall = istNow();
      for (let d = 0; d < 7; d++) {
        const morning = dateAtIST(
          istWall.getFullYear(), istWall.getMonth(), istWall.getDate() + d, 7, 30
        );
        if (morning <= realNow) continue;
        const dayKey = istDayKey(morning);
        const q = quoteForDate(morning);
        await scheduleLocal(
          `\u{2600}\u{FE0F} ${q.text.length > 80 ? q.text.slice(0, 77) + '…' : q.text}`,
          'Open Meridian — check today\u2019s habits & plan.',
          morning,
          'morning-brief',
          { screen: 'MainHome', dedupKey: `morning_${dayKey}` }
        );
      }
    } catch (e) { console.warn('[notificationService] morning brief failed:', e); }

    // Offers expiring soon — 3 & 2 days before expiry at 6:00 PM IST.
    await refreshOfferReminders();

    // IPO reminders — mainboard only, one lot (see refreshIpoReminders).
    await refreshIpoReminders();

    // The daily "keep in touch" digest — ONE notification at 10:00 AM listing
    // everyone who is due that day.
    await schedulePeopleDigest();

    // Vehicle service reminders — next service at lastGeneralServiceKm + interval km
    // OR lastGeneralServiceDate + interval months (whichever first). Only
    // 'General Service' logs reset the clock; other services (wash, insurance,
    // tyre...) are ignored. Intervals are user-editable per vehicle.
    const { vehicles, fills, maintenance, serviceReminderSettings } = useGarageStore.getState();
    const { getNextServiceInfo } = require('../modules/garage/store');
    const now = istNow();
    const WARN_KM_LEFT = 200;
    const WARN_DAYS_LEFT = 14;
    for (const vehicle of (vehicles || [])) {
      const vMaint = (maintenance || []).filter((m) => m.vehicle === vehicle);
      if (vMaint.length === 0) continue;

      const vFills = (fills || []).filter((f) => f.vehicle === vehicle);
      const currentKm = vFills.length > 0 ? Math.max(...vFills.map((f) => f.odometer || 0)) : 0;

      const info = getNextServiceInfo(vehicle, maintenance || [], currentKm, serviceReminderSettings?.[vehicle]);
      if (!info) continue;
      const { dueKm, dueDate, lastServiceDate } = info;

      const intervalMonths = serviceReminderSettings?.[vehicle]?.intervalMonths ?? 3;

      let title: string | null = null;
      let body: string | null = null;

      const kmWindow = dueKm !== null && dueKm - currentKm <= WARN_KM_LEFT;
      const dateWindow = now >= new Date(dueDate.getTime() - WARN_DAYS_LEFT * 86400000);

      if (dueKm !== null && kmWindow) {
        title = `\u{1F6F5} ${vehicle} Service Due Soon`;
        const kmLeft = Math.max(0, dueKm - currentKm);
        body = kmLeft <= 0
          ? `Next service due at ${dueKm.toLocaleString('en-IN')} km. You're due now!`
          : `${kmLeft.toLocaleString('en-IN')} km left until the ${dueKm.toLocaleString('en-IN')} km service mark.`;
      } else if (dateWindow) {
        title = `\u{1F6F5} ${vehicle} Service Due by ${dueDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`;
        body = `Last general service was ${lastServiceDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}. Book the ${intervalMonths}-month service soon.`;
      }

      if (title && body) {
        // ONE nudge per day, at 9 AM (today if that is still ahead, else
        // tomorrow). The old trigger was "now + 60 min" with a constant
        // dedup key, so every app open re-armed it and a due service could
        // notify every hour. The day-keyed dedup makes it strictly once a
        // day per vehicle.
        const trigger = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0);
        if (trigger <= now) trigger.setDate(trigger.getDate() + 1);
        const triggerDay = `${trigger.getFullYear()}-${String(trigger.getMonth() + 1).padStart(2, '0')}-${String(trigger.getDate()).padStart(2, '0')}`;
        await scheduleLocal(
          title,
          body,
          trigger,
          'bills_due',
          { screen: 'AllMaintenance', dedupKey: `service_${vehicle}_${triggerDay}` }
        );
      }
    }
  } finally {
    try { await finishRebuild(); }
    catch (e) { console.warn('[notificationService] rebuild reconciliation failed:', e); }
    isScheduling = false;
    lastScheduleRun = Date.now();
  }
}
