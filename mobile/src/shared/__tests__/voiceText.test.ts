/**
 * voiceText — dictation segment joining (the Gboard-style append logic the
 * VoiceMicButton drives from interim/final recognizer results).
 */
import { joinDictation, normalizeDictationSegment, resolveVoiceLocales } from '../voiceText';

describe('normalizeDictationSegment', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeDictationSegment('  dal   tadka\n now ')).toBe('dal tadka now');
  });

  it('returns empty for whitespace-only segments', () => {
    expect(normalizeDictationSegment('   ')).toBe('');
  });
});

describe('joinDictation', () => {
  it('returns the segment alone for an empty field', () => {
    expect(joinDictation('', 'two chapatis')).toBe('two chapatis');
  });

  it('joins with a single space', () => {
    expect(joinDictation('rice with dal', 'and paneer')).toBe('rice with dal and paneer');
  });

  it('does not double the space when the base already ends with one', () => {
    expect(joinDictation('rice with dal ', 'and paneer')).toBe('rice with dal and paneer');
  });

  it('keeps a trailing newline base intact', () => {
    expect(joinDictation('rice\n', 'dal')).toBe('rice\ndal');
  });

  it('leaves the base untouched for an empty segment', () => {
    expect(joinDictation('existing text', '  ')).toBe('existing text');
  });

  it('normalizes messy recognizer spacing', () => {
    expect(joinDictation('rice', '  with   dal ')).toBe('rice with dal');
  });
});

describe('resolveVoiceLocales', () => {
  const hinglish = ['en-IN', 'hi-IN'];

  it('enables switching when both languages are installed', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en-IN',
      languageSwitch: hinglish,
      installedLocales: ['en-IN', 'hi-IN'],
    });
    expect(r.lang).toBe('en-IN');
    expect(r.languageSwitch).toEqual(['en-in', 'hi-in']);
  });

  it('disables switching when a language pack is missing (the reported failure)', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en-IN',
      languageSwitch: hinglish,
      installedLocales: ['en-IN'],
    });
    expect(r.lang).toBe('en-IN');
    expect(r.languageSwitch).toBeUndefined();
  });

  it('falls back to an installed locale with the same primary subtag', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en-IN',
      languageSwitch: hinglish,
      installedLocales: ['en-US', 'hi-IN'],
    });
    expect(r.lang).toBe('en-us');
    // en-IN itself is not installed, so switching stays off.
    expect(r.languageSwitch).toBeUndefined();
  });

  it('uses the first installed locale when nothing matches', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en-IN',
      installedLocales: ['hi-IN'],
    });
    expect(r.lang).toBe('hi-in');
  });

  it('keeps the requested language and disables switching with no install info', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en-IN',
      languageSwitch: hinglish,
      installedLocales: [],
    });
    expect(r.lang).toBe('en-IN');
    expect(r.languageSwitch).toBeUndefined();
  });

  it('normalizes case and underscores when matching', () => {
    const r = resolveVoiceLocales({
      requestedLang: 'en_IN',
      languageSwitch: ['EN_IN', 'hi_IN'],
      installedLocales: ['en-IN', 'HI-IN'],
    });
    expect(r.lang).toBe('en_IN');
    expect(r.languageSwitch).toEqual(['en-in', 'hi-in']);
  });

  it('defaults the language to en-IN', () => {
    expect(resolveVoiceLocales({}).lang).toBe('en-IN');
  });
});
