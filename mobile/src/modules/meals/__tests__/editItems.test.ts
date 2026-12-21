/**
 * Rebalancing a logged meal's items: a known food plus a weight recomputes
 * its calories and macros; everything else stays as typed.
 */
import { rebalanceItem, savedFoodFor } from '../editItems';
import type { MealFoodItem, SavedFood } from '../store';

const muesli: SavedFood = {
  id: 'f1',
  name: "Bagrry's Muesli",
  per100g: { calories: 380, protein: 10, carbs: 56, fat: 12 },
  savedAt: '2026-12-21T00:00:00.000Z',
};

const item = (patch: Partial<MealFoodItem> = {}): MealFoodItem => ({
  name: '',
  quantity: '',
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  ...patch,
});

describe('savedFoodFor', () => {
  it('matches the name regardless of case and spaces', () => {
    expect(savedFoodFor("  bagrry's muesli ", [muesli])?.id).toBe('f1');
    expect(savedFoodFor('', [muesli])).toBeUndefined();
    expect(savedFoodFor('Oats', [muesli])).toBeUndefined();
  });
});

describe('rebalanceItem', () => {
  it('scales a saved food from its weight', () => {
    const next = rebalanceItem(item({ name: "Bagrry's Muesli", quantity: '50g' }), [muesli]);
    expect(next.calories).toBe(190);
    expect(next.protein).toBe(5);
    expect(next.carbs).toBe(28);
    expect(next.fat).toBe(6);
  });

  it('uses the item own per-100 values when it is not saved', () => {
    const next = rebalanceItem(
      item({ name: 'Oats', quantity: '200g', per100g: { calories: 100, protein: 2, carbs: 10, fat: 1 } }),
      [],
    );
    expect(next.calories).toBe(200);
    expect(next.protein).toBe(4);
  });

  it('leaves the item alone without a weight or without per-100 values', () => {
    const typed = item({ name: 'Oats', quantity: '', calories: 123 });
    expect(rebalanceItem(typed, [])).toBe(typed);
    const unknown = item({ name: 'Mystery', quantity: '100g', calories: 77 });
    expect(rebalanceItem(unknown, [muesli])).toBe(unknown);
  });
});
