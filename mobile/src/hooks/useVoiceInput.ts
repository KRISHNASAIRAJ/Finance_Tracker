/**
 * useVoiceInput — on-device speech recognition wrapper.
 *
 * Uses expo-speech-recognition (Android `SpeechRecognizer`): audio never
 * leaves the device, only the transcript is handed to the assistant.
 * Degrades gracefully to text-only when the native module or permission
 * is unavailable (Expo Go, denied permission, emulator without engine).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export type VoiceError =
  | 'permission-denied'
  | 'not-supported'
  | 'audio'
  | 'network'
  | 'no-speech'
  | 'unknown';

interface VoiceModule {
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: Record<string, unknown>) => void;
  stop: () => Promise<void>;
  abort?: () => Promise<void>;
  addListener: (
    event: 'result' | 'error' | 'end',
    cb: (e: any) => void,
  ) => { remove: () => void };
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
}) {
  const [supported] = useState(() => loadModule() !== null);
  const [listening, setListening] = useState(false);
  const subscriptions = useRef<Array<{ remove: () => void }>>([]);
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

    cleanupListeners();
    subscriptions.current.push(
      mod.addListener('result', (e: any) => {
        const transcript: string | undefined = e?.results?.[0]?.[0]?.transcript;
        if (!transcript) return;
        if (e?.isFinal) callbacks.current.onFinal(transcript);
        else callbacks.current.onInterim?.(transcript);
      }),
      mod.addListener('error', (e: any) => {
        const code = String(e?.error || e?.message || '');
        const mapped: VoiceError = /permission|not-allowed|denied/i.test(code)
          ? 'permission-denied'
          : /audio|recording/i.test(code)
            ? 'audio'
            : /network/i.test(code)
              ? 'network'
              : /no-speech|speech-timeout/i.test(code)
                ? 'no-speech'
                : 'unknown';
        callbacks.current.onError?.(mapped);
        setListening(false);
      }),
      mod.addListener('end', () => {
        setListening(false);
      }),
    );

    try {
      mod.start({
        lang: opts.lang || 'en-IN',
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
      });
      setListening(true);
    } catch {
      callbacks.current.onError?.('unknown');
      setListening(false);
    }
    // lang is read once at start; callbacks go through refs.
  }, [cleanupListeners]);

  useEffect(() => cleanupListeners, [cleanupListeners]);

  return { supported, listening, start, stop };
}
