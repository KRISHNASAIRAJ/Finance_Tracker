/**
 * VoiceMicButton — Wispr-style voice typing for a text field.
 *
 * Tap the mic, speak, tap again: the clip is recorded and transcribed by
 * Groq Whisper (see useWhisperVoice) and appended to the field. Caller
 * vocabulary (`contextualStrings`) is passed to the model as a prompt so
 * meal/finance words are recognised correctly.
 *
 * Errors go to `onError` (screen shows its own hint) or a default alert.
 */
import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useWhisperVoice } from '../../hooks/useWhisperVoice';
import { joinDictation } from '../voiceText';
import { tc } from '../theme/tracend';

export function voiceErrorMessage(err: string): string {
  switch (err) {
    case 'permission-denied':
      return 'Microphone permission denied. Allow microphone access for Meridian in system Settings, or type instead.';
    case 'not-supported':
      return 'Voice input is not available on this device. Type instead.';
    case 'network':
      return 'Voice input needs a network connection here. Reconnect and try again, or type.';
    case 'no-speech':
      return "I didn't catch that. Tap the mic and speak clearly.";
    case 'audio':
      return 'The microphone is busy right now. Close other recording apps and try again.';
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
  /** Accepted for compatibility; Whisper detects the language itself. */
  languageSwitch?: boolean;
  /** Button diameter in dp. Default 40. */
  size?: number;
  disabled?: boolean;
  onError?: (message: string) => void;
  /** Fires on record start/stop so screens can disable submit while live. */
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
  languageSwitch: _languageSwitch = true,
  size = 40,
  disabled,
  onError,
  onListeningChange,
  accessibilityLabel = 'Voice input',
  style,
}: Props) {
  const voice = useWhisperVoice({
    prompt: contextualStrings?.slice(0, 60).join(', '),
    language: lang,
    onText: (text) => {
      const next = joinDictation(value, text);
      onChangeText(maxLength ? next.slice(0, maxLength) : next);
    },
    onError: (message) => {
      if (onError) onError(message);
      else Alert.alert('Voice input', message);
    },
  });

  const { listening } = voice;
  useEffect(() => {
    onListeningChange?.(listening);
  }, [listening, onListeningChange]);

  const diameter = size;

  return (
    <TouchableOpacity
      onPress={voice.toggle}
      activeOpacity={0.7}
      disabled={disabled || voice.transcribing}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: voice.transcribing, selected: listening }}
      style={[
        styles.btn,
        {
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: listening ? tc.proteinBg : 'transparent',
        },
        style,
      ]}
    >
      {voice.transcribing ? (
        <ActivityIndicator size="small" color={tc.protein} />
      ) : (
        <Ionicons
          name={listening ? 'stop' : 'mic-outline'}
          size={Math.round(diameter * 0.48)}
          color={listening ? tc.protein : tc.textMuted}
        />
      )}
      {listening ? <View style={styles.liveDot} /> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: tc.protein,
  },
});
