/**
 * voiceText — dictation segment joining (the Gboard-style append logic the
 * VoiceMicButton drives from interim/final recognizer results).
 */
import { joinDictation, normalizeDictationSegment } from '../voiceText';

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
