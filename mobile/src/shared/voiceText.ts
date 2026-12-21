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

/** Normalize a locale tag for comparison: lowercase, hyphen separator. */
function normalizeLocale(tag: string): string {
  return tag.trim().toLowerCase().replace(/_/g, '-');
}

function primarySubtag(tag: string): string {
  return normalizeLocale(tag).split('-')[0];
}

export interface VoiceLocaleResolution {
  /** Locale to pass as the recognizer language. */
  lang: string;
  /**
   * Languages the recognizer may switch between mid-utterance, or undefined
   * when switching is not safe (fewer than two of the requested languages
   * have their offline pack installed — enabling it anyway makes Android's
   * on-device engine fail with a language error).
   */
  languageSwitch?: string[];
}

/**
 * Resolve recognizer locales against what the device actually has installed.
 *
 * Hinglish dictation asks for en-IN ⇄ hi-IN switching, but the Google
 * on-device engine errors ("language pack not available") when a requested
 * language's offline model is missing. So: only switch when ≥2 requested
 * languages are installed, and pick a language that exists on the device
 * (exact match, else same primary subtag like en-US for en-IN, else the
 * first installed locale). With no installed-locale information, keep the
 * requested language and disable switching (the caller retries with the
 * system service if the engine still refuses).
 */
export function resolveVoiceLocales(args: {
  requestedLang?: string;
  languageSwitch?: string[];
  installedLocales?: readonly string[];
}): VoiceLocaleResolution {
  const requested = args.requestedLang?.trim() || 'en-IN';
  const requestedNorm = normalizeLocale(requested);
  const installed = [...new Set((args.installedLocales ?? []).map(normalizeLocale).filter(Boolean))];

  let lang = requested;
  if (installed.length > 0 && !installed.includes(requestedNorm)) {
    lang =
      installed.find((l) => primarySubtag(l) === primarySubtag(requested)) ??
      installed[0];
  }

  let languageSwitch: string[] | undefined;
  if (args.languageSwitch?.length && installed.length > 0) {
    const wanted = [...new Set(args.languageSwitch.map(normalizeLocale).filter(Boolean))];
    const available = wanted.filter((w) => installed.includes(w));
    if (available.length >= 2) {
      languageSwitch = available.includes(normalizeLocale(lang))
        ? available
        : [normalizeLocale(lang), ...available];
    }
  }

  return { lang, languageSwitch };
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
