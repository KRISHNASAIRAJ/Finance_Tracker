/**
 * GmailConnectCard — the Gmail row on the Auto-capture screen.
 *
 * Connect starts the server-side OAuth flow: the browser handles consent and
 * the refresh token is stored in Vault by the callback, never on the device.
 * Status is re-checked whenever the app returns to the foreground, since the
 * consent happens outside the app.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { mc } from '../../../shared/theme/meridian';
import { Card, PressScale } from '../../../shared/components/meridian';
import { supabase } from '../../../services/supabaseClient';
import { useAuth } from '../../../services/AuthProvider';
import { drainEmailCapture } from '../../../services/emailCapture';

interface GmailStatus {
  connected: boolean;
  status?: string;
  lastSyncAt: string | null;
  lastError: string | null;
  googleEmail?: string | null;
}

export default function GmailConnectCard() {
  const { user } = useAuth();
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const check = useCallback(async () => {
    try {
      const { data, error } = await supabase.functions.invoke('gmail-status', { body: {} });
      if (!error && data) setStatus(data as GmailStatus);
    } catch {
      // Offline: keep the last known status.
    }
  }, []);

  useEffect(() => {
    void check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);

  const connect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('gmail-oauth-start', { body: {} });
      const url = (data as { url?: string } | null)?.url;
      if (!error && url) await Linking.openURL(url);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await supabase.functions.invoke('gmail-disconnect', { body: {} });
      await check();
    } finally {
      setBusy(false);
    }
  };

  /** Fetch now: server reads Gmail, then the new mail lands in the inbox. */
  const syncNow = async () => {
    if (syncing || !user?.id) return;
    setSyncing(true);
    try {
      await supabase.functions.invoke('gmail-sync', { body: {} });
      await drainEmailCapture(user.id);
      await check();
    } catch {
      /* offline / server error: the 10-minute cron retries */
    } finally {
      setSyncing(false);
    }
  };

  const connected = status?.connected === true;
  const syncedAt = status?.lastSyncAt
    ? new Date(status.lastSyncAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
    : null;
  const subtitle = syncing
    ? 'Syncing…'
    : connected
      ? [status?.googleEmail, syncedAt ? `Synced ${syncedAt}` : 'Connected'].filter(Boolean).join(' · ')
      : status
        ? 'Not connected'
        : 'Checking…';

  return (
    <Card pad={false} style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.icon, connected && styles.iconOn]}>
          <Ionicons name="mail-outline" size={17} color={connected ? mc.mint : mc.textDim} />
        </View>
        <View style={styles.main}>
          <Text style={styles.title}>Gmail</Text>
          <Text style={styles.sub} numberOfLines={1}>{subtitle}</Text>
        </View>
        {connected ? (
          <PressScale
            onPress={syncNow}
            scale={0.9}
            style={styles.iconBtn}
            disabled={syncing}
            accessibilityLabel="Sync Gmail now"
          >
            {syncing ? (
              <ActivityIndicator size="small" color={mc.text} />
            ) : (
              <Ionicons name="refresh" size={15} color={mc.text} />
            )}
          </PressScale>
        ) : null}
        <PressScale
          onPress={connected ? disconnect : connect}
          scale={0.95}
          style={styles.btn}
          disabled={busy || !status}
          accessibilityLabel={connected ? 'Disconnect Gmail' : 'Connect Gmail'}
        >
          <Text style={styles.btnText}>{connected ? 'Disconnect' : 'Connect'}</Text>
        </PressScale>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 14, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
  iconOn: { backgroundColor: 'rgba(62,230,176,0.14)' },
  main: { flex: 1, minWidth: 0 },
  title: { fontSize: 14.5, fontWeight: '500', color: mc.text },
  sub: { fontSize: 11.5, color: mc.textDim, marginTop: 1 },
  btn: { paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, backgroundColor: mc.raised },
  btnText: { fontSize: 12, fontWeight: '600', color: mc.text },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
  },
});
