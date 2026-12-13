/**
 * voiceText — pure helpers for appending dictated segments to existing text.
 *
 * Gboard-style dictation: what you already typed stays put, live interim
 * results replace only the in-progress tail, and each final segment commits
 * before the next one starts. Keeping the join logic pure makes it testable
 * without a microphone.
 */

/** Collapse a recognizer segment to single-spaced, trimmed text. */
export function normalizeDictationSegment(segment: string): string {
  return segment.replace(/\s+/g, ' ').trim();
}

/**
 * Append a dictated segment to existing field text: exactly one space
 * between them unless the base already ends in whitespace (or is empty).
 * An empty/whitespace segment leaves the base untouched.
 */
export function joinDictation(base: string, segment: string): string {
  const seg = normalizeDictationSegment(segment);
  if (!seg) return base;
  if (!base) return seg;
  return /\s$/.test(base) ? `${base}${seg}` : `${base} ${seg}`;
}
