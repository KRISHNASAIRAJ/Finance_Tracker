/**
 * AuthGate — Login/skip gate wrapping the app; shows auth screen if unauthenticated.
 */
import { STATUS_BAR_TOP_INSET } from '../theme/statusBarInset';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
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
import { useReducedMotion } from 'react-native-reanimated';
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
import { KeyTeethMeter, MetalKey } from './LoginKeyArt';
import { remainingMorphMs } from './loginKey';
import MeridianMark from './MeridianMark';
import { op } from '../theme/oneplus';
import PermissionGate from './PermissionGate';
import { IS_LIGHT } from '../theme/themeMode';
import { hideNativeSplash } from '../splash';

interface Props {
  children: React.ReactNode;
}

type LoginPhase = 'idle' | 'morph' | 'wrong' | 'ready';

interface MorphDot {
  originX: number;
  originY: number;
  burstDx: number;
  burstDy: number;
  targetDx: number;
  targetDy: number;
  size: number;
  color: string;
  alpha: number;
}

interface FieldBox {
  y: number;
  h: number;
  w: number;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* OxygenOS palette particles (opDark/mcDark values). */
const DOT_COLORS = ['#F2F2F4', '#9B8CFF', '#B9C0CF', '#3EE6B0'];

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

  /* ── Login key morph ──────────────────────────────────────────────────
     On submit the form dissolves into particles, the particles converge
     into a metal key that rotates upright while Supabase answers, then
     settles into "key is ready". Success is only shown after signIn
     confirms; a wrong password wobbles the key and hands the form back.
     Reduced-motion users skip the morph entirely (straight through). */
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<LoginPhase>('idle');
  const [dots, setDots] = useState<MorphDot[]>([]);
  const runRef = useRef(0);
  const floatLoopRef = useRef<Animated.CompositeAnimation | null>(null);
  const groupYRef = useRef(0);
  const emailBoxRef = useRef<FieldBox>({ y: 0, h: 48, w: 0 });
  const passwordBoxRef = useRef<FieldBox>({ y: 0, h: 48, w: 0 });
  const stageSizeRef = useRef({ w: 0, h: 0 });

  const formAnim = useRef(new Animated.Value(0)).current;
  const keyAnim = useRef(new Animated.Value(0)).current;
  const dotsAnim = useRef(new Animated.Value(0)).current;
  const readyAnim = useRef(new Animated.Value(0)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const wobbleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => () => {
    runRef.current += 1;
    floatLoopRef.current?.stop();
  }, []);

  const stopFloat = useCallback(() => {
    floatLoopRef.current?.stop();
    floatLoopRef.current = null;
    floatAnim.setValue(0);
  }, [floatAnim]);

  const startFloat = useCallback(() => {
    floatAnim.setValue(0);
    floatLoopRef.current = Animated.loop(Animated.sequence([
      Animated.timing(floatAnim, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(floatAnim, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]));
    floatLoopRef.current.start();
  }, [floatAnim]);

  const makeDots = useCallback((): MorphDot[] => {
    const stageW = stageSizeRef.current.w || Dimensions.get('window').width;
    const cx = stageW / 2;
    const keyTop = 92;
    const keyH = 204;
    const origins = [
      { x: 32 + Math.random() * Math.max(stageW - 64, 1), y: groupYRef.current + emailBoxRef.current.y + emailBoxRef.current.h / 2 },
      { x: 32 + Math.random() * Math.max(stageW - 64, 1), y: groupYRef.current + passwordBoxRef.current.y + passwordBoxRef.current.h / 2 },
    ];
    return Array.from({ length: 36 }, (_, i) => {
      const o = origins[i % origins.length];
      const inBlade = Math.random() < 0.55;
      const tx = inBlade ? cx - 10 + Math.random() * 32 : cx - 29 + Math.random() * 58;
      const ty = inBlade
        ? keyTop + Math.random() * keyH * 0.56
        : keyTop + keyH * (0.6 + Math.random() * 0.36);
      return {
        originX: o.x,
        originY: o.y,
        burstDx: (Math.random() - 0.5) * 140,
        burstDy: (Math.random() - 0.5) * 90,
        targetDx: tx - o.x,
        targetDy: ty - o.y,
        size: 2 + Math.random() * 4,
        color: DOT_COLORS[Math.floor(Math.random() * DOT_COLORS.length)],
        alpha: 0.55 + Math.random() * 0.45,
      };
    });
  }, []);

  const handleSignIn = useCallback(async () => {
    if (busy) return;
    const run = ++runRef.current;
    setError('');

    if (reducedMotion) {
      setBusy(true);
      const { error: signInError } = await signIn(email, password);
      if (run !== runRef.current) return;
      setBusy(false);
      if (signInError) setError(signInError);
      return;
    }

    setPhase('morph');
    setBusy(true);
    stopFloat();
    setDots(makeDots());
    formAnim.setValue(0);
    keyAnim.setValue(0);
    dotsAnim.setValue(0);
    readyAnim.setValue(0);
    wobbleAnim.setValue(0);
    Animated.timing(formAnim, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.timing(keyAnim, { toValue: 1, duration: 1050, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    Animated.timing(dotsAnim, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();

    const started = Date.now();
    const res = await signIn(email, password);
    const owed = remainingMorphMs(Date.now() - started);
    if (owed > 0) await delay(owed);
    if (run !== runRef.current) return;

    if (res.error) {
      setPhase('wrong');
      Animated.sequence([
        Animated.timing(wobbleAnim, { toValue: -3.5, duration: 110, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(wobbleAnim, { toValue: 2.5, duration: 130, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(wobbleAnim, { toValue: -1.2, duration: 110, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(wobbleAnim, { toValue: 0, duration: 100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
      await delay(450);
      if (run !== runRef.current) return;
      setPhase('idle');
      setBusy(false);
      setError(res.error);
      setPassword('');
      setDots([]);
      keyAnim.setValue(0);
      dotsAnim.setValue(0);
      Animated.timing(formAnim, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      return;
    }

    setPhase('ready');
    Animated.timing(readyAnim, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    startFloat();
  }, [busy, email, password, signIn, reducedMotion, formAnim, keyAnim, dotsAnim, readyAnim, wobbleAnim, makeDots, startFloat, stopFloat]);

  const handleContinue = useCallback(() => {
    stopFloat();
    setPhase('idle');
    setBusy(false);
    formAnim.setValue(0);
    keyAnim.setValue(0);
    dotsAnim.setValue(0);
    readyAnim.setValue(0);
    wobbleAnim.setValue(0);
    setDots([]);
    /* The session is already confirmed; entering the app must not depend
       on the auth listener having flipped `user` yet. */
    setSkipped(true);
  }, [formAnim, keyAnim, dotsAnim, readyAnim, wobbleAnim, stopFloat]);

  const formStyle = {
    opacity: formAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [
      { translateY: formAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 10] }) },
      { scale: formAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] }) },
    ],
  };
  const keyStyle = {
    opacity: keyAnim.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateY: keyAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
      { rotate: keyAnim.interpolate({ inputRange: [0, 1], outputRange: ['-84deg', '0deg'] }) },
      { scale: keyAnim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
    ],
  };
  const processingStyle = {
    opacity: keyAnim.interpolate({ inputRange: [0.2, 0.55], outputRange: [0, 1], extrapolate: 'clamp' as const }),
  };
  const readyItemStyle = (start: number) => ({
    opacity: readyAnim.interpolate({ inputRange: [start, Math.min(start + 0.35, 1)], outputRange: [0, 1], extrapolate: 'clamp' as const }),
    transform: [
      { translateY: readyAnim.interpolate({ inputRange: [start, Math.min(start + 0.35, 1)], outputRange: [8, 0], extrapolate: 'clamp' as const }) },
      { scale: readyAnim.interpolate({ inputRange: [start, Math.min(start + 0.35, 1)], outputRange: [0.98, 1], extrapolate: 'clamp' as const }) },
    ],
  });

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

  // One-time permission step before sign-in (and before the app for an
  // already signed-in user). It resolves itself instantly after the first
  // answer, so this only renders on a fresh install / cleared data.
  if (!permissionsDone) {
    return <PermissionGate onDone={handlePermissionsDone} />;
  }

  /* During the key morph the session may already have flipped — the
     morph screen keeps the gate until the rider taps Continue. */
  const inMorph = phase === 'morph' || phase === 'wrong' || phase === 'ready';
  if (!inMorph && (user || skipped)) {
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        onLayout={(e) => {
          stageSizeRef.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
        }}
      >
        <Animated.View style={[styles.center, formStyle]} pointerEvents={phase === 'idle' ? 'auto' : 'none'}>
          <MeridianMark width={96} height={77} />
          <Text style={styles.title}>Sign In</Text>
          <Text style={styles.subtitle}>Enter your Supabase credentials</Text>

          <View style={styles.meterWrap}>
            <KeyTeethMeter passwordLength={password.length} />
          </View>

          {error !== '' && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View
            style={styles.inputGroup}
            onLayout={(e) => {
              groupYRef.current = e.nativeEvent.layout.y;
            }}
          >
            <View
              style={styles.inputWrap}
              onLayout={(e) => {
                emailBoxRef.current = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height, w: e.nativeEvent.layout.width };
              }}
            >
              <TextInput
                style={styles.input}
                placeholder="Email"
                placeholderTextColor={colors.outline}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoFocus
                editable={phase === 'idle'}
              />
            </View>
            <View
              style={styles.inputWrap}
              onLayout={(e) => {
                passwordBoxRef.current = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height, w: e.nativeEvent.layout.width };
              }}
            >
              <TextInput
                style={styles.input}
                placeholder="Password"
                placeholderTextColor={colors.outline}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                editable={phase === 'idle'}
              />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, busy && { opacity: 0.5 }]}
            onPress={handleSignIn}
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
        </Animated.View>

        {phase !== 'idle' && (
          <View style={styles.scene} pointerEvents="box-none">
            {dots.map((d, i) => (
              <Animated.View
                key={i}
                style={{
                  position: 'absolute',
                  left: d.originX,
                  top: d.originY,
                  width: d.size,
                  height: d.size,
                  borderRadius: 999,
                  backgroundColor: d.color,
                  opacity: dotsAnim.interpolate({ inputRange: [0, 0.82, 1], outputRange: [d.alpha, d.alpha, 0], extrapolate: 'clamp' }),
                  transform: [
                    { translateX: dotsAnim.interpolate({ inputRange: [0, 0.32, 1], outputRange: [0, d.burstDx, d.targetDx], extrapolate: 'clamp' }) },
                    { translateY: dotsAnim.interpolate({ inputRange: [0, 0.32, 1], outputRange: [0, d.burstDy, d.targetDy], extrapolate: 'clamp' }) },
                  ],
                }}
              />
            ))}
            <Animated.View style={[styles.keyWrap, keyStyle]}>
              <Animated.View style={{ transform: [{ rotate: wobbleAnim.interpolate({ inputRange: [-4, 4], outputRange: ['-4deg', '4deg'] }) }] }}>
                <Animated.View style={{ transform: [{ translateY: floatAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) }] }}>
                  <MetalKey width={120} />
                </Animated.View>
              </Animated.View>
            </Animated.View>
            <Animated.Text style={[styles.processing, processingStyle]}>Processing…</Animated.Text>
            <View style={styles.readyBlock}>
              <Animated.Text style={[styles.readyEyebrow, readyItemStyle(0.05)]}>Access granted</Animated.Text>
              <Animated.Text style={[styles.readyTitle, readyItemStyle(0.19)]}>Your key is ready</Animated.Text>
              <Animated.Text style={[styles.readySub, readyItemStyle(0.33)]}>Signed in as {email.trim()}</Animated.Text>
              <Animated.View style={[styles.sessionPill, readyItemStyle(0.47)]}>
                <View style={styles.sessionDot} />
                <Text style={styles.sessionPillText}>Session active</Text>
              </Animated.View>
              <Animated.View style={[styles.continueWrap, readyItemStyle(0.61)]}>
                <TouchableOpacity style={styles.primaryBtn} onPress={handleContinue} activeOpacity={0.8}>
                  <Text style={styles.primaryBtnText}>Continue</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
          </View>
        )}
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
  meterWrap: {
    marginTop: -12,
  },
  inputWrap: {
    width: '100%',
  },
  /* Login key morph scene (OxygenOS opDark/mcDark values via `op`). */
  scene: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  keyWrap: {
    marginTop: 84,
    alignItems: 'center',
  },
  processing: {
    marginTop: 14,
    fontSize: 12,
    color: op.faint,
  },
  readyBlock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 32,
    paddingBottom: 36,
    alignItems: 'center',
  },
  readyEyebrow: {
    fontSize: 12,
    color: op.muted,
    marginBottom: 6,
  },
  readyTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: op.white,
    marginBottom: 8,
  },
  readySub: {
    fontSize: 13,
    color: op.muted,
    marginBottom: 14,
    textAlign: 'center',
  },
  sessionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(62, 230, 176, 0.3)',
    backgroundColor: 'rgba(62, 230, 176, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginBottom: 22,
  },
  sessionDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: op.mint,
  },
  sessionPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: op.mint,
  },
  continueWrap: {
    width: '100%',
  },
});
