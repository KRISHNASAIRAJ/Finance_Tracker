/**
 * PermissionGate — the one-time permission step shown at launch, before the
 * sign-in screen (or the app for an already signed-in user).
 *
 * Asks for the permissions the app actually uses, one OS dialog at a time:
 * notifications, SMS capture, microphone and location. Every one is optional
 * and "Not now" is remembered, so the gate never nags on every launch.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { isSmsCaptureSupported, requestSmsPermission } from '../../services/smsCapture';
import { ensureLocationPermission } from '../../services/weather';

const ASKED_KEY = 'meridian.permissions-asked.v1';

type PermKey = 'notifications' | 'sms' | 'microphone' | 'location';
type PermState = 'idle' | 'granted' | 'denied';

const INITIAL: Record<PermKey, PermState> = {
  notifications: 'idle',
  sms: 'idle',
  microphone: 'idle',
  location: 'idle',
};

const ROWS: Array<{ key: PermKey; icon: keyof typeof Ionicons.glyphMap; label: string }> = [
  { key: 'notifications', icon: 'notifications-outline', label: 'Notifications' },
  { key: 'sms', icon: 'chatbubble-ellipses-outline', label: 'SMS capture' },
  { key: 'microphone', icon: 'mic-outline', label: 'Microphone' },
  { key: 'location', icon: 'location-outline', label: 'Location' },
];

interface Props {
  onDone: () => void;
}

export default function PermissionGate({ onDone }: Props) {
  const [ready, setReady] = useState(false);
  const [states, setStates] = useState(INITIAL);
  const [asking, setAsking] = useState(false);
  const [finished, setFinished] = useState(false);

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

  const finish = async () => {
    try {
      await AsyncStorage.setItem(ASKED_KEY, '1');
    } catch {
      /* best effort: the gate simply shows again next launch */
    }
    onDone();
  };

  const ask = async () => {
    if (asking) return;
    setAsking(true);
    const next = { ...states };

    // One dialog at a time: the OS drops a second request while one is open.
    try {
      next.notifications = (await requestNotificationPermission()) ? 'granted' : 'denied';
    } catch {
      next.notifications = 'denied';
    }
    setStates({ ...next });

    if (Platform.OS === 'android' && isSmsCaptureSupported()) {
      try {
        next.sms = (await requestSmsPermission()) ? 'granted' : 'denied';
      } catch {
        next.sms = 'denied';
      }
      setStates({ ...next });
    }

    if (Platform.OS === 'android') {
      try {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        next.microphone = result === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
      } catch {
        next.microphone = 'denied';
      }
      setStates({ ...next });
    }

    try {
      next.location = (await ensureLocationPermission()) ? 'granted' : 'denied';
    } catch {
      next.location = 'denied';
    }
    setStates({ ...next });

    setAsking(false);
    setFinished(true);
  };

  if (!ready) {
    return <View style={styles.container} />;
  }

  const rows = ROWS.filter((r) => {
    if (r.key === 'sms') return Platform.OS === 'android' && isSmsCaptureSupported();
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
        <Text style={styles.sub}>One-time setup.</Text>

        <View style={styles.card}>
          {rows.map((r, i) => {
            const state = states[r.key];
            return (
              <View key={r.key} style={[styles.row, i > 0 && styles.rowDivider]}>
                <View style={styles.tile}>
                  <Ionicons name={r.icon} size={17} color={mc.text} />
                </View>
                <Text style={styles.rowLabel}>{r.label}</Text>
                {state === 'idle' ? (
                  <View style={styles.dot} />
                ) : (
                  <Text style={[styles.state, state === 'granted' ? styles.stateOn : styles.stateOff]}>
                    {state === 'granted' ? 'ON' : 'BLOCKED'}
                  </Text>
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

        {!finished ? (
          <TouchableOpacity
            style={styles.secondary}
            onPress={finish}
            activeOpacity={0.7}
            disabled={asking}
          >
            <Text style={styles.secondaryText}>Not now</Text>
          </TouchableOpacity>
        ) : null}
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
  },
  sub: { fontSize: 13, color: mc.textDim, textAlign: 'center', marginTop: 6, marginBottom: 24 },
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
  tile: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: mc.raised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { flex: 1, fontSize: 15, color: mc.text },
  state: { fontSize: 10, letterSpacing: 1, fontWeight: '700' },
  stateOn: { color: mc.mint },
  stateOff: { color: mc.textFaint },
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
