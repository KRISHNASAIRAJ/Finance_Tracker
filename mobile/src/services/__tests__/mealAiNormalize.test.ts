/**
 * mealAiNormalize — AI meal payloads are model output and can be malformed
 * (string numbers, missing names, null rows). The meal screens call
 * .trim()/.toString()/reduce on items, so normalization at the service
 * boundary is what stands between a bad payload and a crash.
 */
jest.mock('../supabaseClient', () => ({
  supabase: { functions: { invoke: jest.fn() } },
}));

import {
  normalizeMealItems,
  normalizeMealResult,
  normalizeMealManageResult,
} from '../aiServices';

describe('normalizeMealItems', () => {
  it('coerces string numbers and rounds macros', () => {
    expect(
      normalizeMealItems([
        { name: 'Dal', quantity: '1 bowl', calories: '320', protein: '12.34', carbs: 45, fat: 8 },
      ])
    ).toEqual([{ name: 'Dal', quantity: '1 bowl', calories: 320, protein: 12.3, carbs: 45, fat: 8 }]);
  });

  it('drops nulls, non-objects and nameless rows instead of crashing', () => {
    expect(
      normalizeMealItems([null, undefined, 'oops', 42, { calories: 100 }, { name: '  ', calories: 5 }])
    ).toEqual([]);
  });

  it('defaults missing quantity and negative/NaN macros to safe values', () => {
    expect(normalizeMealItems([{ name: 'Egg', calories: -10, protein: 'x' }])).toEqual([
      { name: 'Egg', quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0 },
    ]);
  });

  it('returns [] for non-array payloads', () => {
    expect(normalizeMealItems(undefined)).toEqual([]);
    expect(normalizeMealItems({ items: [] })).toEqual([]);
    expect(normalizeMealItems('junk')).toEqual([]);
  });
});

describe('normalizeMealResult', () => {
  it('normalizes a well-formed payload', () => {
    const r = normalizeMealResult({
      items: [{ name: 'Rice', quantity: '200g', calories: 260, protein: 5, carbs: 56, fat: 1 }],
      message: 'Looks good',
      hasQuestions: true,
      isComplete: false,
    });
    expect(r.items).toHaveLength(1);
    expect(r.message).toBe('Looks good');
    expect(r.hasQuestions).toBe(true);
    expect(r.isComplete).toBe(false);
  });

  it('survives empty/garbage payloads', () => {
    expect(normalizeMealResult(undefined)).toEqual({
      items: [],
      message: '',
      hasQuestions: false,
      isComplete: true,
    });
    expect(normalizeMealResult(null).items).toEqual([]);
  });
});

describe('normalizeMealManageResult', () => {
  it('keeps valid changes and drops malformed ones', () => {
    const r = normalizeMealManageResult({
      message: 'Here you go',
      proposedChanges: [
        { type: 'add', mealType: 'lunch', reason: 'added', items: [{ name: 'Banana', calories: 105 }] },
        { type: 'bogus', items: [] },
        null,
        { type: 'delete', entryId: 'abc', reason: '', items: 'junk' },
      ],
    });
    expect(r.proposedChanges).toHaveLength(2);
    expect(r.proposedChanges[0]).toMatchObject({ type: 'add', mealType: 'lunch' });
    expect(r.proposedChanges[0].items[0].name).toBe('Banana');
    expect(r.proposedChanges[1]).toMatchObject({ type: 'delete', entryId: 'abc', items: [] });
  });
});
