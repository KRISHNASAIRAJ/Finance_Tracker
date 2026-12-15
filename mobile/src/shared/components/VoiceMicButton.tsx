/**
 * VoiceMicButton — Gboard-style voice typing for a text field.
 *
 * Tap the mic and speak: live interim words stream into the field exactly
 * like Google Keyboard dictation, finals commit segment by segment, and the
 * recognizer keeps listening (continuous) until tapped again. Accuracy
 * settings mirror Gboard's engine: Google on-device ASR service when
 * available, quality formatting/punctuation, Hinglish language switching
 * (en-IN ⇄ hi-IN), plus caller-supplied contextual vocabulary biasing.
 *
 * Renders nothing where speech recognition is unavailable (Expo Go, iOS
 * without permission, emulator) — the text field remains fully usable.
 * Errors go to `onError` (screen shows its own hint) or a default alert.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Alert,
  StyleSheet,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useVoiceInput, type VoiceError } from '../../hooks/useVoiceInput';
import { joinDictation } from '../voiceText';
import { tc, tr } from '../theme/tracend';

export function voiceErrorMessage(err: VoiceError): string {
  switch (err) {
    case 'permission-denied':
      return 'Microphone permission denied. Allow microphone access for Meridian in system Settings, or type instead.';
    case 'not-supported':
      return 'Voice input is not available on this device. Type instead.';
    case 'network':
      return 'Voice recognition needs a network connection here. Reconnect and try again, or type.';
    case 'no-speech':
      return "I didn't catch that. Tap the mic and speak clearly.";
    case 'audio':
      return 'The microphone is busy right now. Close other recording apps and try again.';
    case 'language':
      return "This device couldn't load the speech language for voice typing. Type instead, or tap the mic again.";
    case 'unavailable':
      return 'Speech recognition is busy right now. Try again in a moment.';
    default:
      return 'Voice input hit a problem. Type instead.';
  }
}

interface Props {
  /** Current field text (dictation appends to it). */
  value: string;
  onChangeText: (text: string) => void;
  /** Hard cap applied to appended text (mirrors the field's maxLength). */
  maxLength?: number;
  /** Vocabulary biasing for the recognizer (e.g. food names for meals). */
  contextualStrings?: string[];
  lang?: string;
  /** Allow en-IN ⇄ hi-IN switching mid-speech (Hinglish). Default true. */
  languageSwitch?: boolean;
  /** Button diameter in dp. Default 40. */
  size?: number;
  disabled?: boolean;
  onError?: (message: string) => void;
  /** Fires on listen start/stop so screens can disable submit while live. */
  onListeningChange?: (listening: boolean) => void;
  accessibilityLabel?: string;
  style?: ViewStyle;
}

export default function VoiceMicButton({
  value,
  onChangeText,
  maxLength,
  contextualStrings,
  lang,
  languageSwitch = true,
  size = 40,
  disabled,
  onError,
  onListeningChange,
  accessibilityLabel,
  style,
}: Props) {
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChangeText);
  onChangeRef.current = onChangeText;
  const maxRef = useRef(maxLength);
  maxRef.current = maxLength;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onListeningRef = useRef(onListeningChange);
  onListeningRef.current = onListeningChange;

  // Committed dictation base for the live session: interim results are
  // base + tail; each final folds its segment into the base.
  const baseRef = useRef('');
  const activeRef = useRef(false);
  const pulse = useRef(new Animated.Value(1)).current;

  const applyText = useCallback((text: string) => {
    const max = maxRef.current;
    onChangeRef.current(max ? text.slice(0, max) : text);
  }, []);

  const voice = useVoiceInput({
    lang: lang || 'en-IN',
    continuous: true,
    addsPunctuation: true,
    contextualStrings,
    preferGoogleService: true,
    languageSwitch: languageSwitch ? ['en-IN', 'hi-IN'] : undefined,
    onInterim: (text) => {
      if (!activeRef.current) return;
      applyText(joinDictation(baseRef.current, text));
    },
    onFinal: (text) => {
      if (!activeRef.current) return;
      baseRef.current = joinDictation(baseRef.current, text);
      applyText(baseRef.current);
    },
    onError: (err) => {
      activeRef.current = false;
      const message = voiceErrorMessage(err);
      if (onErrorRef.current) onErrorRef.current(message);
      else Alert.alert('Voice input', message);
    },
  });

  const { listening } = voice;
  useEffect(() => {
    onListeningRef.current?.(listening);
    if (!listening) {
      activeRef.current = false;
      pulse.stopAnimation();
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.14, duration: 550, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 550, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

  const toggle = useCallback(async () => {
    if (disabled) return;
    if (voice.listening) {
      // Keep activeRef true during stop() so the final segment lands before
      // the session closes; the listening=false effect ends it after.
      await voice.stop().catch(() => {});
      activeRef.current = false;
      return;
    }
    baseRef.current = valueRef.current;
    activeRef.current = true;
    await voice.start();
  }, [disabled, voice]);

  if (!voice.supported) return null;

  return (
    <Animated.View
      style={[
        styles.wrap,
        style,
        { width: size, height: size, borderRadius: size / 2, transform: [{ scale: pulse }] },
        listening ? styles.wrapActive : styles.wrapIdle,
      ]}
    >
      <TouchableOpacity
        style={styles.touch}
        onPress={toggle}
        disabled={disabled}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={
          accessibilityLabel || (listening ? 'Stop voice input' : 'Start voice input')
        }
        accessibilityState={{ disabled: !!disabled, selected: listening }}
      >
        <Ionicons
          name={listening ? 'stop' : 'mic-outline'}
          size={Math.round(size * 0.52)}
          color={listening ? '#FFFFFF' : tc.action}
        />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapIdle: {
    backgroundColor: tc.actionDim,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tc.border,
  },
  wrapActive: {
    backgroundColor: tc.attention,
  },
  touch: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tr.full,
  },
});
