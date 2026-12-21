/**
 * AuthGate — Login/skip gate wrapping the app; shows auth screen if unauthenticated.
 */
import { STATUS_BAR_TOP_INSET } from '../theme/statusBarInset';
import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  TouchableOpacity,
  SafeAreaView,
  Platform,
  KeyboardAvoidingView,
  AppState,
} from 'react-native';
import { useAuth } from '../../services/AuthProvider';
import { rounded } from '../theme/spacing';
import { colors } from '../theme/colors';
import { useFinanceStore } from '../../modules/finance/store';
import { useInvestmentsStore } from '../../modules/equity/store';
import { useHabitStore } from '../../modules/habits/store';
import { useSleepStore } from '../../modules/sleep/store';
import { useTasksStore } from '../../modules/tasks/store';
import { useGarageStore } from '../../modules/garage/store';
import { usePersonalStore } from '../../modules/personal/store';
import EKGLoader from './EKGLoader';
import MeridianMark from './MeridianMark';
import PermissionGate from './PermissionGate';
import { IS_LIGHT } from '../theme/themeMode';
import { hideNativeSplash } from '../splash';

interface Props {
  children: React.ReactNode;
}

type HydratableStore = {
  persist?: {
    hasHydrated?: () => boolean;
    onFinishHydration?: (cb: () => void) => () => void;
  };
};

// The stores behind the first painted screens (Home + main tabs). Persisted
// Zustand stores rehydrate asynchronously from AsyncStorage, so rendering on
// auth-resolve alone painted empty/zero screens that popped into real data a
// frame later — the launch flicker. The native splash stays held until these
// have hydrated (typically <300ms; 2.5s cap so a broken store can never trap
// the user on the splash screen).
const CORE_HYDRATION_STORES = [
  useFinanceStore,
  useInvestmentsStore,
  useHabitStore,
  useSleepStore,
  useTasksStore,
  useGarageStore,
  usePersonalStore,
] as unknown as HydratableStore[];

function useCoreStoresHydrated(): boolean {
  const allHydrated = () =>
    CORE_HYDRATION_STORES.every((s) => !s.persist?.hasHydrated || s.persist.hasHydrated());
  const [ready, setReady] = useState(allHydrated);
  useEffect(() => {
    if (ready) return;
    const check = () => {
      if (allHydrated()) setReady(true);
    };
    const unsubs = CORE_HYDRATION_STORES.map((s) =>
      s.persist?.onFinishHydration?.(check),
    ).filter((u): u is () => void => typeof u === 'function');
    const timer = setTimeout(() => setReady(true), 2500);
    check();
    return () => {
      unsubs.forEach((u) => u());
      clearTimeout(timer);
    };
  }, [ready]);
  return ready;
}

export default function AuthGate({ children }: Props) {
  const { user, loading, signIn } = useAuth();
  const [skipped, setSkipped] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const [permissionsDone, setPermissionsDone] = useState(false);
  const handlePermissionsDone = useCallback(() => setPermissionsDone(true), []);

  // Never leave a permanent blank screen if the auth session lookup stalls
  // after a task resume. Show the gate so the user can continue offline.
  useEffect(() => {
    const timer = setTimeout(() => setAuthTimedOut(true), 5000);
    return () => clearTimeout(timer);
  }, []);

  // Ready = auth resolved AND persisted stores hydrated. Painting earlier
  // showed empty screens that popped into real values (launch flicker).
  const storesReady = useCoreStoresHydrated();
  const appReady = (!loading || authTimedOut) && storesReady;

  // Hide the held native splash once the first real UI (app children or
  // this gate) is ready to show — hiding it earlier caused blank flashes.
  useEffect(() => {
    if (appReady) hideNativeSplash();
  }, [appReady]);

  // Activity recreations (returning from Recents) can reshow the splash.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && appReady) hideNativeSplash();
    });
    return () => sub.remove();
  }, [appReady]);

  if (!appReady) {
    // The launch overlay (LoadingScreen) covers the auth check — nothing to
    // render here yet; the native splash persists until the app mounts.
    return null;
  }

  // One-time permission step AFTER the rider is in (signed in or skipped):
  // every request then lives in one place instead of splitting the flow into
  // before-login and after-login parts. It resolves itself instantly after the
  // first answer, so this only renders on a fresh install / cleared data.
  if (user || skipped) {
    if (!permissionsDone) {
      return <PermissionGate onDone={handlePermissionsDone} />;
    }
    return <>{children}</>;
  }

  if (!showLogin) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <MeridianMark width={120} height={96} />
          <Text style={styles.title}>Welcome to Meridian</Text>
          <Text style={styles.subtitle}>
            Sign in to sync your data across devices and enable cloud backup.
          </Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => setShowLogin(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.skipBtn}
            onPress={() => setSkipped(true)}
            activeOpacity={0.8}
          >
            <Text style={styles.skipBtnText}>Skip — Use Offline</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={styles.center}>
          <MeridianMark width={96} height={77} />
          <Text style={styles.title}>Sign In</Text>
          <Text style={styles.subtitle}>Enter your Supabase credentials</Text>

          {error !== '' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.inputGroup}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor={colors.outline}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoFocus
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor={colors.outline}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, busy && { opacity: 0.5 }]}
            onPress={async () => {
              if (busy) return;
              setBusy(true);
              setError('');
              const { error: signInError } = await signIn(email, password);
              setBusy(false);
              if (signInError) setError(signInError);
            }}
            activeOpacity={0.8}
            disabled={busy}
          >
            {busy ? (
              <EKGLoader size={44} />
            ) : (
              <Text style={styles.primaryBtnText}>Sign In</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.skipBtn}
            onPress={() => setShowLogin(false)}
            activeOpacity={0.8}
          >
            <Text style={styles.skipBtnText}>Back</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: STATUS_BAR_TOP_INSET,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.onSurface,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
    marginBottom: 28,
    lineHeight: 20,
  },
  inputGroup: {
    width: '100%',
    gap: 12,
    marginBottom: 20,
  },
  input: {
    backgroundColor: colors.surfaceContainer,
    borderRadius: rounded.DEFAULT,
    borderWidth: 1,
    borderColor: (IS_LIGHT ? 'rgba(20,19,16,0.06)' : 'rgba(255,255,255,0.06)'),
    height: 48,
    paddingHorizontal: 14,
    color: colors.onSurface,
    fontSize: 15,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: IS_LIGHT ? '#101010' : colors.primaryContainer,
    borderRadius: rounded.DEFAULT,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#ffffff',
  },
  skipBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  skipBtnText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
  },
  errorBox: {
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderRadius: rounded.DEFAULT,
    padding: 10,
    marginBottom: 16,
    width: '100%',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.25)',
  },
  errorText: {
    fontSize: 12,
    color: '#ef4444',
    textAlign: 'center',
  },
});
