/**
 * prevMealSuggestion — the "from yesterday" suggestion shown while entering
 * a meal: most recent previous day's same-meal items as a ready description.
 */
import {
  buildMealDescription,
  findPreviousMealSuggestion,
} from '../prevMealSuggestion';
import type { MealLogEntry } from '../store';

const entry = (over: Partial<MealLogEntry>): MealLogEntry => ({
  id: Math.random().toString(36).slice(2),
  date: '2026-12-12T06:30:00.000Z',
  mealType: 'lunch',
  items: [],
  notes: '',
  ...over,
});

describe('buildMealDescription', () => {
  it('puts the quantity first and comma-joins', () => {
    expect(
      buildMealDescription([
        { name: 'roti', quantity: '2' },
        { name: 'dal tadka', quantity: '1 bowl' },
        { name: 'salad' },
      ])
    ).toBe('2 roti, 1 bowl dal tadka, salad');
  });

  it('drops nameless items', () => {
    expect(buildMealDescription([{ name: '  ' }, { name: 'rice' }])).toBe('rice');
  });
});

describe('findPreviousMealSuggestion', () => {
  const yesterdayLunch = entry({
    date: '2026-12-12T06:30:00.000Z',
    mealType: 'lunch',
    items: [
      { name: 'roti', quantity: '2', calories: 240, protein: 6, carbs: 48, fat: 3 },
      { name: 'paneer curry', quantity: '150g', calories: 330, protein: 18, carbs: 9, fat: 24 },
    ],
  });

  it('returns yesterday same-meal items with totals', () => {
    const s = findPreviousMealSuggestion([yesterdayLunch], '2026-12-13', 'lunch');
    expect(s).not.toBeNull();
    expect(s!.label).toBe('Yesterday');
    expect(s!.description).toBe('2 roti, 150g paneer curry');
    expect(s!.calories).toBe(570);
    expect(s!.protein).toBe(24);
    expect(s!.itemCount).toBe(2);
  });

  it('ignores other meal types on the previous day', () => {
    const dinner = entry({
      date: '2026-12-12T13:30:00.000Z',
      mealType: 'dinner',
      items: [{ name: 'biryani', quantity: '1 plate', calories: 600, protein: 20, carbs: 70, fat: 25 }],
    });
    expect(findPreviousMealSuggestion([dinner], '2026-12-13', 'lunch')).toBeNull();
  });

  it('looks back up to 7 days and labels older days by date', () => {
    const older = entry({
      date: '2026-12-09T06:30:00.000Z',
      mealType: 'breakfast',
      items: [{ name: 'poha', quantity: '1 plate', calories: 280, protein: 6, carbs: 45, fat: 8 }],
    });
    const s = findPreviousMealSuggestion([older], '2026-12-13', 'breakfast');
    expect(s).not.toBeNull();
    expect(s!.dateStr).toBe('2026-12-09');
    expect(s!.label).not.toBe('Yesterday');
    expect(s!.description).toBe('1 plate poha');
  });

  it('returns null when nothing in the last 7 days matches', () => {
    const old = entry({
      date: '2026-12-01T06:30:00.000Z',
      mealType: 'lunch',
      items: [{ name: 'rice', quantity: '1 bowl', calories: 200, protein: 4, carbs: 45, fat: 1 }],
    });
    expect(findPreviousMealSuggestion([old], '2026-12-13', 'lunch')).toBeNull();
  });

  it('prefers the most recent matching day', () => {
    const twoDaysAgo = entry({
      date: '2026-12-11T06:30:00.000Z',
      mealType: 'lunch',
      items: [{ name: 'khichdi', quantity: '1 bowl', calories: 350, protein: 11, carbs: 55, fat: 9 }],
    });
    const s = findPreviousMealSuggestion([twoDaysAgo, yesterdayLunch], '2026-12-13', 'lunch');
    expect(s!.dateStr).toBe('2026-12-12');
  });
});
