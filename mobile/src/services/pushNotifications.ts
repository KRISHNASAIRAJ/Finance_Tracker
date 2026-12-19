/**
 * pushNotifications — Expo push notification setup, token registration, and notification handler.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { isExpoGo } from '../shared/isExpoGo';

let Notifications: any = null;
let _pushToken: string | null = null;

async function getNotifications() {
  if (Notifications) return Notifications;
  try {
    Notifications = require('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    return Notifications;
  } catch {
    return null;
  }
}

export async function registerPushToken(userId: string, supabase: any) {
  try {
    if (isExpoGo()) return null;

    const N = await getNotifications();
    if (!N) return null;

    const { status } = await N.getPermissionsAsync();
    if (status !== 'granted') {
      const { status: newStatus } = await N.requestPermissionsAsync();
      if (newStatus !== 'granted') return null;
    }

    const tokenData = await N.getExpoPushTokenAsync();
    const token = tokenData.data as string;
    if (!token || token === _pushToken) return token;

    _pushToken = token;

    await supabase
      .from('device_tokens')
      .upsert(
        { user_id: userId, token, platform: 'android', updated_at: new Date().toISOString() },
        { onConflict: 'user_id,token' },
      );

    return token;
  } catch {
    return null;
  }
}

export function getPushToken(): string | null {
  return _pushToken;
}

/**
 * Identifiers of notification responses already handed to the tap handler.
 * Persisted (capped) because `getLastNotificationResponseAsync()` keeps
 * returning the response that launched the app on later cold starts —
 * without this, every launch would replay the last tap.
 */
const HANDLED_NOTIFICATION_IDS_KEY = 'meridian-handled-notification-ids';
const HANDLED_NOTIFICATION_IDS_CAP = 20;
const seenInSession = new Set<string>();

async function loadHandledNotificationIds(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(HANDLED_NOTIFICATION_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

async function rememberHandledNotificationId(key: string): Promise<Set<string>> {
  const ids = await loadHandledNotificationIds();
  ids.add(key);
  const capped = Array.from(ids).slice(-HANDLED_NOTIFICATION_IDS_CAP);
  try {
    await AsyncStorage.setItem(HANDLED_NOTIFICATION_IDS_KEY, JSON.stringify(capped));
  } catch (e) {
    /* storage unavailable — the in-session set still dedupes */
    __DEV__ && console.warn('[pushNotifications] suppressed error', e);
  }
  return ids;
}

/**
 * True when this exact response (identifier + action) was already handled —
 * in this session, or in an earlier one (persisted). Records it otherwise.
 */
async function claimNotificationResponse(key: string | null): Promise<boolean> {
  if (!key) return true;
  if (seenInSession.has(key)) return false;
  seenInSession.add(key);
  const stored = await loadHandledNotificationIds();
  if (stored.has(key)) return false;
  await rememberHandledNotificationId(key);
  return true;
}

export function setupNotificationHandler(
  onTap?: (
    data: Record<string, string>,
    actionIdentifier?: string,
    notificationId?: string
  ) => void
) {
  if (isExpoGo()) return;

  getNotifications().then((N) => {
    if (!N) return;

    const emit = async (data: any, actionIdentifier?: string, notificationId?: string) => {
      if (!data || typeof data !== 'object' || Object.keys(data).length === 0) return;
      const key = notificationId ? `${notificationId}|${actionIdentifier ?? 'default'}` : null;
      if (!(await claimNotificationResponse(key))) return;
      onTap?.(data, actionIdentifier, notificationId);
    };

    N.addNotificationResponseReceivedListener((response: any) => {
      const data = response?.notification?.request?.content?.data;
      const notificationId = response?.notification?.request?.identifier;
      // Tapping a notification clears it from the panel. Android usually
      // auto-dismisses, but OEM builds keep some posted — dismiss explicitly
      // (best-effort, fire-and-forget) whatever the destination.
      if (notificationId && typeof N.dismissNotificationAsync === 'function') {
        N.dismissNotificationAsync(notificationId).catch(() => {});
      }
      void emit(
        data,
        response?.actionIdentifier,
        notificationId,
      );
    });

    // Cold start: when the app was killed and the user taps a notification,
    // the listener above is registered too late to see that tap — Android
    // just launches the app onto Home. `getLastNotificationResponseAsync`
    // replays the launching response so it can be routed like any other tap
    // (deduped above so a later cold start doesn't replay it again).
    if (typeof N.getLastNotificationResponseAsync === 'function') {
      N.getLastNotificationResponseAsync()
        .then((response: any) => {
          if (!response) return;
          void emit(
            response?.notification?.request?.content?.data,
            response?.actionIdentifier,
            response?.notification?.request?.identifier,
          );
        })
        .catch(() => {});
    }
  });
}
