/**
 * useWhisperVoice — record → transcribe (Groq Whisper) → text.
 *
 * The one voice engine in the app: expo-audio records a short clip, the
 * ai-transcribe edge function turns it into text. Callers decide what to do
 * with the transcript (append to a field, send a chat message).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';

import { transcribeVoice } from '../services/transcribeVoice';

export interface WhisperVoiceOptions {
  /** Vocabulary hints (food names, merchants, task words). */
  prompt?: string;
  /** Locale tag; the edge function forwards only the first two letters. */
  language?: string;
  /** Called with the transcript when a recording finishes. */
  onText?: (text: string) => void;
  /** Called with a human-readable problem description. */
  onError?: (message: string) => void;
}

export interface WhisperVoice {
  listening: boolean;
  transcribing: boolean;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  toggle: () => void;
}

export function useWhisperVoice({
  prompt,
  language,
  onText,
  onError,
}: WhisperVoiceOptions = {}): WhisperVoice {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [transcribing, setTranscribing] = useState(false);

  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const promptRef = useRef(prompt);
  promptRef.current = prompt;
  const languageRef = useRef(language);
  languageRef.current = language;

  // Leaving the screen mid-recording must release the microphone. The
  // recorder's shared object is released with the component, so the cleanup
  // must never read recorder.isRecording (crash: "Cannot use shared object
  // that was already released") — a ref carries the last known state.
  const recordingRef = useRef(false);
  recordingRef.current = recorderState.isRecording;
  useEffect(
    () => () => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      try {
        recorder.stop().catch(() => {});
      } catch {
        /* the recorder was already released */
      }
    },
    [recorder],
  );

  const start = useCallback(async () => {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        onErrorRef.current?.('Microphone permission denied. Allow microphone access for Meridian in system Settings.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      onErrorRef.current?.('The microphone is busy right now. Close other recording apps and try again.');
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) {
        onErrorRef.current?.("I didn't catch that. Tap the mic and speak clearly.");
        return;
      }
      const base64 = await new File(uri).base64();
      if (!base64) {
        onErrorRef.current?.("I didn't catch that. Tap the mic and speak clearly.");
        return;
      }
      setTranscribing(true);
      const text = await transcribeVoice(base64, {
        mimeType: 'audio/m4a',
        prompt: promptRef.current,
        language: languageRef.current,
      });
      if (!text) {
        onErrorRef.current?.("I didn't catch that. Tap the mic and speak clearly.");
        return;
      }
      onTextRef.current?.(text);
    } catch {
      onErrorRef.current?.('Voice input needs a network connection here. Reconnect and try again, or type.');
    } finally {
      setTranscribing(false);
    }
  }, [recorder]);

  const listening = recorderState.isRecording;
  const toggle = useCallback(() => {
    if (transcribing) return;
    if (listening) stop();
    else start();
  }, [transcribing, listening, start, stop]);

  return { listening, transcribing, start, stop, toggle };
}
