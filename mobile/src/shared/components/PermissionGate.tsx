/**
 * PermissionGate — the one-time permission step shown at launch, before the
 * sign-in screen (or the app for an already signed-in user).
 *
 * Requests are sequential and individually timed out: a suppressed Android
 * dialog can leave a request promise pending forever, which used to freeze
 * the whole step. Notification access is a special permission with no
 * dialog, so it gets its own row (and opens the system list).
 *
 * When SMS is blocked (Android's restricted setting for sideloaded apps)
 * the gate opens App info automatically, then the notification-access list
 * after returning, instead of making the user hunt through Settings.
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
import AsyncStorage from '@react-native-async-storage/async-storage';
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
import { ensureLocationPermission } from '../../services/weather';

const ASKED_KEY = 'meridian.permissions-asked.v1';

type PermKey = 'notifications' | 'sms' | 'notificationAccess' | 'microphone' | 'location';
type PermState = 'idle' | 'asking' | 'granted' | 'denied';

const INITIAL: Record<PermKey, PermState> = {
  notifications: 'idle',
  sms: 'idle',
  notificationAccess: 'idle',
  microphone: 'idle',
  location: 'idle',
};

const ROWS: Array<{ key: PermKey; icon: keyof typeof Ionicons.glyphMap; label: string }> = [
  { key: 'notifications', icon: 'notifications-outline', label: 'Notifications' },
  { key: 'sms', icon: 'chatbubble-ellipses-outline', label: 'SMS capture' },
  { key: 'notificationAccess', icon: 'mail-unread-outline', label: 'Notification access' },
  { key: 'microphone', icon: 'mic-outline', label: 'Microphone' },
  { key: 'location', icon: 'location-outline', label: 'Location' },
];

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

interface Props {
  onDone: () => void;
}

export default function PermissionGate({ onDone }: Props) {
  const [ready, setReady] = useState(false);
  const [states, setStates] = useState(INITIAL);
  const [asking, setAsking] = useState(false);
  const [finished, setFinished] = useState(false);
  const pendingNotifAccess = useRef(false);

  // Already answered on an earlier launch → fall straight through.
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(ASKED_KEY)
      .catch(() => '1')
      .then((asked) => {
        if (!mounted) return;
        if (asked) onDone();
        else setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, [onDone]);

  const smsSupported = Platform.OS === 'android' && isSmsCaptureSupported();

  /** Real state of the special-access permissions (no dialog to show). */
  const refreshAccess = useCallback(async () => {
    if (!smsSupported) return;
    try {
      const status = await getSmsCaptureStatus();
      setStates((s) => ({
        ...s,
        sms: status.smsPermission ? 'granted' : s.sms,
        notificationAccess: status.notificationAccess ? 'granted' : s.notificationAccess,
      }));
    } catch {
      /* status is best-effort */
    }
  }, [smsSupported]);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  // Coming back from App info / notification access: update the rows, and
  // continue to the notification-access list if that was the next step.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      refreshAccess().then(async () => {
        if (!pendingNotifAccess.current) return;
        pendingNotifAccess.current = false;
        try {
          const status = await getSmsCaptureStatus();
          if (!status.notificationAccess) {
            setTimeout(() => openNotificationAccessSettings().catch(() => {}), 350);
          }
        } catch {
          /* nothing to open */
        }
      });
    });
    return () => sub.remove();
  }, [refreshAccess]);

  const finish = async () => {
    try {
      await AsyncStorage.setItem(ASKED_KEY, '1');
    } catch {
      /* best effort: the gate simply shows again next launch */
    }
    onDone();
  };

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

    // Location first: it is the request most easily suppressed by another
    // pending OS dialog, and the most visible when it silently fails.
    await askOne('location', () => ensureLocationPermission());

    await askOne('notifications', () => requestNotificationPermission());

    if (Platform.OS === 'android') {
      await askOne('microphone', async () => {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      });
    }

    // SMS last: when it is blocked by Android's restricted setting, the
    // next screen should be App info, not another permission dialog.
    let smsDenied = false;
    if (smsSupported) {
      smsDenied = !(await askOne('sms', () => requestSmsPermission()));
      await refreshAccess();
    }

    setAsking(false);
    setFinished(true);

    if (smsDenied) {
      // Android cannot be asked to allow restricted settings from code; the
      // best we can do is land the user on the page that has the toggle.
      pendingNotifAccess.current = true;
      setTimeout(() => Linking.openSettings().catch(() => {}), 450);
    }
  };

  const openSmsSettings = () => {
    pendingNotifAccess.current = true;
    Linking.openSettings().catch(() => {});
  };

  if (!ready) {
    return <View style={styles.container} />;
  }

  const rows = ROWS.filter((r) => {
    if (r.key === 'sms' || r.key === 'notificationAccess') return smsSupported;
    if (r.key === 'microphone') return Platform.OS === 'android';
    return true;
  });

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.mark}>
          <MeridianMark width={96} height={77} />
        </View>
        <Text style={styles.title}>Permissions</Text>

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
                ) : r.key === 'notificationAccess' ? (
                  <TouchableOpacity
                    style={styles.rowBtn}
                    onPress={() => openNotificationAccessSettings().catch(() => {})}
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
                    onPress={() => Linking.openSettings().catch(() => {})}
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

        <TouchableOpacity style={styles.secondary} onPress={finish} activeOpacity={0.7}>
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
    marginBottom: 24,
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
