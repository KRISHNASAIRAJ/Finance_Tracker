/**
 * useVoiceInput — on-device speech recognition wrapper.
 *
 * Uses expo-speech-recognition (Android `SpeechRecognizer`): audio never
 * leaves the device, only the transcript is handed to the assistant.
 * Degrades gracefully to text-only when the native module or permission
 * is unavailable (Expo Go, denied permission, emulator without engine).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { resolveVoiceLocales } from '../shared/voiceText';

export type VoiceError =
  | 'permission-denied'
  | 'not-supported'
  | 'audio'
  | 'network'
  | 'no-speech'
  | 'language'
  | 'unavailable'
  | 'unknown';

interface VoiceModule {
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: Record<string, unknown>) => void;
  stop: () => Promise<void>;
  abort?: () => Promise<void>;
  getSpeechRecognitionServices?: () => string[];
  getSupportedLocales?: (options: {
    androidRecognitionServicePackage?: string;
  }) => Promise<{ locales: string[]; installedLocales: string[] }>;
  addListener: (
    event: 'result' | 'error' | 'end',
    cb: (e: any) => void,
  ) => { remove: () => void };
}

/** Google on-device ASR service — the same engine Gboard voice typing uses. */
const GOOGLE_ASR_PACKAGE = 'com.google.android.as';

/**
 * Continuous recognition is unsupported on Android 12 and below (the library
 * only wires it through on newer releases) — requesting it there would just
 * error, so fall back to one-shot segments the caller can re-tap.
 */
function effectiveContinuous(requested?: boolean): boolean {
  if (!requested) return false;
  if (Platform.OS !== 'android') return true;
  const v = Platform.Version;
  return typeof v === 'number' && v >= 33;
}

function loadModule(): VoiceModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-speech-recognition');
    return (mod?.ExpoSpeechRecognitionModule ?? null) as VoiceModule | null;
  } catch {
    return null;
  }
}

export function useVoiceInput(opts: {
  onFinal: (text: string) => void;
  onInterim?: (text: string) => void;
  onError?: (error: VoiceError) => void;
  lang?: string;
  /**
   * Keep listening across multiple final segments until stopped (dictation).
   * Several finals arrive; interim results restart after each. Android 13+.
   */
  continuous?: boolean;
  /**
   * Formatted output — capitalization and punctuation (Android
   * EXTRA_ENABLE_FORMATTING "quality", iOS addsPunctuation). This is what
   * makes transcripts read like Gboard voice typing instead of raw words.
   */
  addsPunctuation?: boolean;
  /** Vocabulary biasing (Android EXTRA_BIASING_STRINGS, iOS contextualStrings). */
  contextualStrings?: string[];
  /** Prefer the Google on-device engine when the device offers it. */
  preferGoogleService?: boolean;
  /**
   * Allow the recognizer to switch between these languages mid-utterance
   * (e.g. ['en-IN', 'hi-IN'] for Hinglish). Android only.
   */
  languageSwitch?: string[];
}) {
  const [supported] = useState(() => loadModule() !== null);
  const [listening, setListening] = useState(false);
  const subscriptions = useRef<Array<{ remove: () => void }>>([]);
  // Incremented per recognition attempt so stale listeners from a previous
  // attempt (e.g. before an automatic fallback retry) can ignore events.
  const sessionRef = useRef(0);
  const callbacks = useRef(opts);
  callbacks.current = opts;

  const cleanupListeners = useCallback(() => {
    subscriptions.current.forEach((s) => {
      try {
        s.remove();
      } catch (e) {
        /* already removed */
        __DEV__ && console.warn('[useVoiceInput] suppressed error', e);
      }
    });
    subscriptions.current = [];
  }, []);

  const stop = useCallback(async () => {
    const mod = loadModule();
    if (mod) {
      try {
        await mod.stop();
      } catch (e) {
        /* already stopped */
        __DEV__ && console.warn('[useVoiceInput] suppressed error', e);
      }
    }
    cleanupListeners();
    setListening(false);
  }, [cleanupListeners]);

  const start = useCallback(async () => {
    const mod = loadModule();
    if (!mod) {
      callbacks.current.onError?.('not-supported');
      return;
    }
    // A second tap (or a retry after an error) must not collide with a live
    // session: the recognizer refuses to start twice ("busy").
    try {
      await mod.stop();
    } catch {
      /* nothing was running */
    }
    try {
      const perm = await mod.requestPermissionsAsync();
      if (!perm?.granted) {
        callbacks.current.onError?.('permission-denied');
        return;
      }
    } catch {
      callbacks.current.onError?.('permission-denied');
      return;
    }

    // Options are read once at start via the callbacks ref; event callbacks
    // also go through refs, so callers can pass fresh closures freely.
    const o = callbacks.current;
    const startSession = ++sessionRef.current;

    // Prefer the Google on-device engine when the device offers it, then
    // ask that engine which locales are actually installed. Language
    // switching (Hinglish) is only enabled when ≥2 requested languages
    // have offline packs — otherwise Android fails the session with a
    // "language pack not available" error before it starts.
    let googlePkg: string | undefined;
    if (o.preferGoogleService && mod.getSpeechRecognitionServices) {
      try {
        const services = mod.getSpeechRecognitionServices();
        if (Array.isArray(services) && services.includes(GOOGLE_ASR_PACKAGE)) {
          googlePkg = GOOGLE_ASR_PACKAGE;
        }
      } catch (e) {
        __DEV__ && console.warn('[useVoiceInput] suppressed error', e);
      }
    }

    let installedLocales: string[] = [];
    if (mod.getSupportedLocales) {
      try {
        const res = await mod.getSupportedLocales(
          googlePkg ? { androidRecognitionServicePackage: googlePkg } : {},
        );
        installedLocales = res?.installedLocales ?? [];
      } catch (e) {
        __DEV__ && console.warn('[useVoiceInput] suppressed error', e);
      }
    }
    if (startSession !== sessionRef.current) return;

    const resolution = resolveVoiceLocales({
      requestedLang: o.lang,
      languageSwitch: o.languageSwitch,
      installedLocales,
    });

    // Fallback ladder for a refused session: level 0 = resolved locales on
    // the preferred service; level 1 = first installed locale, no switch;
    // level 2 = omit lang entirely on the system-default service. A
    // language/unavailable error retries the next level silently instead
    // of surfacing an error for a pack the device simply does not have.
    const buildOptions = (level: number): Record<string, unknown> => {
      const startOptions: Record<string, unknown> = {
        interimResults: true,
        continuous: effectiveContinuous(o.continuous),
        maxAlternatives: 1,
      };
      if (level === 0) startOptions.lang = resolution.lang;
      else if (level === 1) startOptions.lang = installedLocales[0] || 'en-US';
      if (o.addsPunctuation) startOptions.addsPunctuation = true;
      if (o.contextualStrings?.length) startOptions.contextualStrings = o.contextualStrings;
      if (level < 2 && googlePkg) {
        startOptions.androidRecognitionServicePackage = googlePkg;
      }
      if (level === 0 && resolution.languageSwitch?.length) {
        startOptions.androidIntentOptions = {
          EXTRA_LANGUAGE_MODEL: 'free_form',
          EXTRA_ENABLE_LANGUAGE_DETECTION: true,
          EXTRA_ENABLE_LANGUAGE_SWITCH: 'balanced',
          EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES: resolution.languageSwitch,
        };
      }
      return startOptions;
    };

    const begin = (level: number) => {
      const sid = ++sessionRef.current;
      cleanupListeners();
      subscriptions.current.push(
        mod.addListener('result', (e: any) => {
          if (sid !== sessionRef.current) return;
          const transcript: string | undefined = e?.results?.[0]?.[0]?.transcript;
          if (!transcript) return;
          if (e?.isFinal) callbacks.current.onFinal(transcript);
          else callbacks.current.onInterim?.(transcript);
        }),
        mod.addListener('error', (e: any) => {
          if (sid !== sessionRef.current) return;
          const code = String(e?.error || e?.message || '');
          const mapped: VoiceError = /permission|not-allowed|denied/i.test(code)
            ? 'permission-denied'
            : /audio|recording/i.test(code)
              ? 'audio'
              : /network/i.test(code)
                ? 'network'
                : /no-speech|speech-timeout/i.test(code)
                  ? 'no-speech'
                  : /language|locale/i.test(code)
                    ? 'language'
                    : /busy|service|unavailable/i.test(code)
                      ? 'unavailable'
                      : 'unknown';
          if ((mapped === 'language' || mapped === 'unavailable') && level < 2) {
            void (async () => {
              try {
                await mod.stop();
              } catch (err) {
                __DEV__ && console.warn('[useVoiceInput] suppressed error', err);
              }
              if (sid !== sessionRef.current) return;
              begin(level + 1);
            })();
            return;
          }
          callbacks.current.onError?.(mapped);
          setListening(false);
        }),
        mod.addListener('end', () => {
          if (sid !== sessionRef.current) return;
          setListening(false);
        }),
      );

      try {
        mod.start(buildOptions(level));
        setListening(true);
      } catch {
        callbacks.current.onError?.('unknown');
        setListening(false);
      }
    };

    begin(0);
  }, [cleanupListeners]);

  // Unmount: stop the recognizer too — leaving listeners removed but the mic
  // live would keep recording (and block the next session with "busy").
  useEffect(
    () => () => {
      cleanupListeners();
      const mod = loadModule();
      if (mod) {
        try {
          void Promise.resolve(mod.stop()).catch(() => {});
        } catch (e) {
          __DEV__ && console.warn('[useVoiceInput] suppressed error', e);
        }
      }
    },
    [cleanupListeners]
  );

  return { supported, listening, start, stop };
}
