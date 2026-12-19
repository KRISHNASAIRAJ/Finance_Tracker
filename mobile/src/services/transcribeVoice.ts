/**
 * transcribeVoice — speech-to-text for voice typing.
 *
 * The app records a short clip (expo-audio) and sends it here; the
 * ai-transcribe edge function calls Groq Whisper and returns the text.
 * Kept as a tiny wrapper so the network shape is mockable in tests.
 */
import { supabase } from './supabaseClient';

export interface TranscribeOptions {
  mimeType?: string;
  /** Vocabulary hints (food names, merchant names…) to bias the model. */
  prompt?: string;
  /** BCP-47-ish tag; the function only forwards the first two letters. */
  language?: string;
}

/** Returns the recognised text ('' when nothing was heard). Throws on a failed call. */
export async function transcribeVoice(
  base64Audio: string,
  options: TranscribeOptions = {},
): Promise<string> {
  if (!base64Audio) return '';
  const { data, error } = await supabase.functions.invoke('ai-transcribe', {
    body: {
      audio: base64Audio,
      mimeType: options.mimeType ?? 'audio/m4a',
      prompt: options.prompt ?? '',
      language: options.language ?? '',
    },
  });
  if (error) throw new Error(error.message || 'Transcription failed');
  const text = (data as { text?: string } | null)?.text;
  return typeof text === 'string' ? text.trim() : '';
}
