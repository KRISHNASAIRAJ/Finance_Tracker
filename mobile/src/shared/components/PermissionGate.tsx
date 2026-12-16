/**
 * PermissionGate — the permission step shown at launch, before the
 * sign-in screen (or the app for an already signed-in user).
 *
 * Checked on EVERY launch against the real system state: when everything
 * is already on the gate skips itself, otherwise it shows what is off.
 *
 * Requests are sequential and individually timed out: a suppressed Android
 * dialog can leave a request promise pending forever, which used to freeze
 * the whole step. Notification access (a special access with no dialog) is
 * asked FIRST: the system list opens, and if the toggle comes back still
 * off — Android's restricted setting for sideloaded apps — the gate opens
 * App info automatically so restricted settings can be allowed there, then
 * returns to the list. Tapping a Restricted row likewise goes straight to
 * App info first (its ⋮ menu holds Allow restricted settings) instead of
 * the listener list's warning screen; the next tap opens the list itself.
 * Only then do the runtime permissions run (SMS last; a denied SMS also
 * detours through App info and is asked once more).
 * Settings trips are awaited via an AppState resume waiter.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';

import { STATUS_BAR_TOP_INSET } from '../theme/statusBarInset';
import { mc, mr } from '../theme/meridian';
import MeridianMark from './MeridianMark';
import { requestNotificationPermission } from '../../services/notificationService';
import {
  getSmsCaptureStatus,
  isSmsCaptureSupported,
  openNotificationAccessSettings,
  requestSmsPermission,
} from '../../services/smsCapture';
import { ensureLocationPermission, hasLocationPermission } from '../../services/weather';

type PermKey = 'notifications' | 'sms' | 'notificationAccess' | 'microphone' | 'location';
type PermState = 'idle' | 'asking' | 'granted' | 'denied' | 'restricted';

const INITIAL: Record<PermKey, PermState> = {
  notifications: 'idle',
  sms: 'idle',
  notificationAccess: 'idle',
  microphone: 'idle',
  location: 'idle',
};

/** Notification access first: everything else is asked after it settles. */
const ROWS: Array<{ key: PermKey; icon: keyof typeof Ionicons.glyphMap; label: string }> = [
  { key: 'notificationAccess', icon: 'mail-unread-outline', label: 'Notification access' },
  { key: 'notifications', icon: 'notifications-outline', label: 'Notifications' },
  { key: 'sms', icon: 'chatbubble-ellipses-outline', label: 'SMS capture' },
  { key: 'microphone', icon: 'mic-outline', label: 'Microphone' },
  { key: 'location', icon: 'location-outline', label: 'Location' },
];

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** App info for this app (where restricted settings can be allowed). */
function openAppInfoSettings(): void {
  Linking.openSettings().catch(() => undefined);
}

/** A permission request that never resolves must not freeze the step. */
function withTimeout(p: Promise<boolean>, ms = 15000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    p.then((v) => {
      clearTimeout(timer);
      resolve(v);
    }).catch(() => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

function rowVisible(key: PermKey, smsSupported: boolean): boolean {
  if (key === 'sms' || key === 'notificationAccess') return smsSupported;
  if (key === 'microphone') return Platform.OS === 'android';
  return true;
}

function allOn(states: Record<PermKey, PermState>, smsSupported: boolean): boolean {
  return ROWS.filter((r) => rowVisible(r.key, smsSupported)).every(
    (r) => states[r.key] === 'granted',
  );
}

interface Props {
  onDone: () => void;
}

export default function PermissionGate({ onDone }: Props) {
  const [ready, setReady] = useState(false);
  const [states, setStates] = useState(INITIAL);
  const [asking, setAsking] = useState(false);
  const [finished, setFinished] = useState(false);
  const resumeWaiter = useRef<{
    resolve: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  /** Rows already sent to App info by a Restricted tap (next tap: the list). */
  const sentToAppInfo = useRef<Set<PermKey>>(new Set());

  const smsSupported = Platform.OS === 'android' && isSmsCaptureSupported();

  /** Real current state of every permission (granted or still off). */
  const checkAll = useCallback(async (): Promise<Record<PermKey, PermState>> => {
    const next: Record<PermKey, PermState> = { ...INITIAL };
    try {
      const status = await Notifications.getPermissionsAsync();
      if (status.status === 'granted') next.notifications = 'granted';
    } catch {
      /* best-effort check */
    }
    try {
      if (await hasLocationPermission()) next.location = 'granted';
    } catch {
      /* best-effort check */
    }
    if (Platform.OS === 'android') {
      try {
        const mic = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (mic) next.microphone = 'granted';
      } catch {
        /* best-effort check */
      }
    }
    if (smsSupported) {
      try {
        const status = await getSmsCaptureStatus();
        if (status.smsPermission) next.sms = 'granted';
        if (status.notificationAccess) next.notificationAccess = 'granted';
      } catch {
        /* best-effort check */
      }
    }
    return next;
  }, [smsSupported]);

  /**
   * Merge a fresh system read into the rows. Granted always wins; a
   * 'restricted' verdict from the flow is kept (it is more informative
   * than not-granted); a key mid-ask is left to its own askOne result.
   */
  const syncFromSystem = useCallback(async (): Promise<Record<PermKey, PermState>> => {
    const fresh = await checkAll();
    setStates((prev) => {
      const merged = { ...prev };
      (Object.keys(fresh) as PermKey[]).forEach((key) => {
        if (prev[key] === 'asking') return;
        if (fresh[key] === 'granted') merged[key] = 'granted';
        else if (prev[key] === 'restricted') merged[key] = 'restricted';
        else merged[key] = fresh[key];
      });
      return merged;
    });
    return fresh;
  }, [checkAll]);

  // Every launch: check everything first. All on → straight through;
  // anything off → show the gate with the real states.
  useEffect(() => {
    let mounted = true;
    checkAll()
      .then((fresh) => {
        if (!mounted) return;
        if (allOn(fresh, smsSupported)) {
          onDone();
          return;
        }
        setStates(fresh);
        setReady(true);
      })
      .catch(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [checkAll, onDone, smsSupported]);

  /**
   * Wait until the app next becomes active (return from a Settings trip),
   * capped so a stuck trip cannot freeze the flow forever.
   */
  const waitForResume = useCallback(
    () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          resumeWaiter.current = null;
          resolve();
        }, 120000);
        resumeWaiter.current = {
          timer,
          resolve: () => {
            clearTimeout(timer);
            resumeWaiter.current = null;
            resolve();
          },
        };
      }),
    [],
  );

  // Leave no pending waiter (or its timer) behind on unmount.
  useEffect(() => {
    return () => {
      if (resumeWaiter.current) {
        clearTimeout(resumeWaiter.current.timer);
        resumeWaiter.current = null;
      }
    };
  }, []);

  // Coming back from system Settings: refresh the rows and let any flow
  // step waiting on that return continue.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void syncFromSystem();
      resumeWaiter.current?.resolve();
    });
    return () => sub.remove();
  }, [syncFromSystem]);

  /** Open a settings screen and wait for the return trip to complete. */
  const openSettingsAndWait = async (open: () => Promise<unknown>): Promise<void> => {
    const waited = waitForResume();
    await open().catch(() => undefined);
    await waited;
  };

  const finish = () => onDone();

  const askOne = async (key: PermKey, fn: () => Promise<boolean>): Promise<boolean> => {
    setStates((s) => ({ ...s, [key]: 'asking' }));
    let granted = false;
    try {
      granted = await withTimeout(fn());
    } catch {
      granted = false;
    }
    setStates((s) => ({ ...s, [key]: granted ? 'granted' : 'denied' }));
    return granted;
  };

  const ask = async () => {
    if (asking) return;
    setAsking(true);
    setFinished(false);
    await syncFromSystem();

    // 1) Notification access FIRST.
    if (smsSupported) {
      let status = await getSmsCaptureStatus();
      if (!status.notificationAccess) {
        setStates((s) => ({ ...s, notificationAccess: 'asking' }));
        await openSettingsAndWait(() => openNotificationAccessSettings());
        status = await getSmsCaptureStatus();
        if (!status.notificationAccess) {
          // Still off: restricted settings is the usual cause on
          // sideloaded installs. App info holds the ⋮ → Allow toggle.
          await openSettingsAndWait(() => Linking.openSettings());
          status = await getSmsCaptureStatus();
          if (!status.notificationAccess) {
            // Restricted settings allowed (or the user just needs the
            // list again): send them back to the toggle itself.
            await delay(500);
            await openSettingsAndWait(() => openNotificationAccessSettings());
            status = await getSmsCaptureStatus();
          }
        }
        setStates((s) => ({
          ...s,
          notificationAccess: status.notificationAccess ? 'granted' : 'restricted',
        }));
      }
    }

    // 2) Runtime dialogs.
    await askOne('notifications', () => requestNotificationPermission());
    await askOne('location', () => ensureLocationPermission());
    if (Platform.OS === 'android') {
      await askOne('microphone', async () => {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      });
    }

    // 3) SMS last: a denial detours through App info (restricted
    // settings), then SMS is asked exactly once more.
    if (smsSupported) {
      let granted = await askOne('sms', () => requestSmsPermission());
      if (!granted) {
        const status = await getSmsCaptureStatus();
        if (status.smsPermission) {
          granted = true;
          setStates((s) => ({ ...s, sms: 'granted' }));
        } else {
          await openSettingsAndWait(() => Linking.openSettings());
          const afterTrip = await getSmsCaptureStatus();
          if (afterTrip.smsPermission) {
            granted = true;
            setStates((s) => ({ ...s, sms: 'granted' }));
          } else {
            granted = await askOne('sms', () => requestSmsPermission());
          }
          if (!granted) {
            setStates((s) => ({ ...s, sms: 'restricted' }));
          }
        }
      }
    }

    await syncFromSystem();
    setAsking(false);
    setFinished(true);
  };

  const openSmsSettings = () => {
    openAppInfoSettings();
  };

  /**
   * Tap on a Restricted row. Notification access opens App info first
   * (straight to the ⋮ → Allow restricted settings toggle, no warning
   * screen to dismiss and navigate from manually); the next tap opens the
   * listener list to actually enable it, alternating from there. Every
   * other restricted row lives in App info directly.
   */
  const onRestrictedPress = (key: PermKey) => {
    if (key !== 'notificationAccess') {
      openAppInfoSettings();
      return;
    }
    if (sentToAppInfo.current.has(key)) {
      sentToAppInfo.current.delete(key);
      openNotificationAccessSettings().catch(() => undefined);
    } else {
      sentToAppInfo.current.add(key);
      openAppInfoSettings();
    }
  };

  if (!ready) {
    return <View style={styles.container} />;
  }

  const rows = ROWS.filter((r) => rowVisible(r.key, smsSupported));
  const onCount = rows.filter((r) => states[r.key] === 'granted').length;

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.mark}>
          <MeridianMark width={96} height={77} />
        </View>
        <Text style={styles.title}>Permissions</Text>
        <Text style={styles.progress}>{`${onCount} of ${rows.length} on`}</Text>

        <View style={styles.card}>
          {rows.map((r, i) => {
            const state = states[r.key];
            return (
              <View key={r.key} style={[styles.row, i > 0 && styles.rowDivider]}>
                <Ionicons name={r.icon} size={17} color={mc.textDim} />
                <Text style={styles.rowLabel}>{r.label}</Text>
                {state === 'asking' ? (
                  <ActivityIndicator size="small" color={mc.textDim} />
                ) : state === 'granted' ? (
                  <Text style={styles.stateOn}>ON</Text>
                ) : state === 'restricted' ? (
                  <View style={styles.restrictedBox}>
                    <Text style={styles.stateRestricted}>Restricted</Text>
                    <TouchableOpacity
                      onPress={() => onRestrictedPress(r.key)}
                      activeOpacity={0.8}
                      hitSlop={8}
                    >
                      <Text style={styles.rowBtnText}>
                        {r.key === 'notificationAccess' ? 'Enable' : 'Settings'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : r.key === 'notificationAccess' ? (
                  <TouchableOpacity
                    style={styles.rowBtn}
                    onPress={() => openNotificationAccessSettings().catch(() => undefined)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.rowBtnText}>Enable</Text>
                  </TouchableOpacity>
                ) : r.key === 'sms' && state === 'denied' ? (
                  <TouchableOpacity style={styles.rowBtn} onPress={openSmsSettings} activeOpacity={0.8}>
                    <Text style={styles.rowBtnText}>Settings</Text>
                  </TouchableOpacity>
                ) : r.key === 'location' && state === 'denied' ? (
                  <TouchableOpacity
                    style={styles.rowBtn}
                    onPress={() => Linking.openSettings().catch(() => undefined)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.rowBtnText}>Settings</Text>
                  </TouchableOpacity>
                ) : state === 'denied' ? (
                  <Text style={styles.stateOff}>OFF</Text>
                ) : (
                  <View style={styles.dot} />
                )}
              </View>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.primary, asking && styles.disabled]}
          onPress={finished ? finish : ask}
          activeOpacity={0.85}
          disabled={asking}
        >
          {asking ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryText}>{finished ? 'Continue' : 'Allow'}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.secondary, asking && styles.disabled]}
          onPress={finish}
          activeOpacity={0.7}
          disabled={asking}
        >
          <Text style={styles.secondaryText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: mc.canvas, paddingTop: STATUS_BAR_TOP_INSET },
  content: { flex: 1, justifyContent: 'center', paddingHorizontal: 28 },
  mark: { alignSelf: 'center', marginBottom: 22 },
  title: {
    fontSize: 26,
    fontWeight: '500',
    letterSpacing: -0.5,
    color: mc.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  progress: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
    color: mc.textDim,
    textAlign: 'center',
    marginBottom: 18,
  },
  card: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    borderWidth: 1,
    borderColor: mc.glassBorder,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mc.line },
  rowLabel: { flex: 1, fontSize: 15, color: mc.text },
  stateOn: { fontSize: 10, letterSpacing: 1, fontWeight: '700', color: mc.mint },
  stateOff: { fontSize: 10, letterSpacing: 1, fontWeight: '700', color: mc.textFaint },
  stateRestricted: { fontSize: 10, letterSpacing: 0.5, fontWeight: '700', color: mc.amber },
  restrictedBox: { alignItems: 'flex-end', gap: 2 },
  rowBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: mr.chip,
    backgroundColor: mc.chip,
    borderWidth: 1,
    borderColor: mc.lineSoft,
  },
  rowBtnText: { fontSize: 11.5, fontWeight: '600', color: mc.text },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: mc.track },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: mc.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  disabled: { opacity: 0.6 },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  secondary: { alignItems: 'center', paddingVertical: 14 },
  secondaryText: { color: mc.textDim, fontSize: 13, fontWeight: '500' },
});
