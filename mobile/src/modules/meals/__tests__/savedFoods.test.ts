/**
 * savedFoods tests - the starter daily foods, save-by-name and the maths
 * that turns a per-100g fact into a portion.
 */
import { STARTER_FOODS, useMealStore } from '../store';
import { scaleMacros } from '../nutrition';

beforeEach(() => {
  useMealStore.setState({ savedFoods: [...STARTER_FOODS] });
});

describe('saved foods', () => {
  it('starts with the daily foods', () => {
    const names = useMealStore.getState().savedFoods.map((f) => f.name);
    expect(names.some((n) => n.includes('Muesli'))).toBe(true);
    expect(names.some((n) => n.includes('Buffalo Milk'))).toBe(true);
  });

  it('saves a food and updates it by name instead of duplicating', () => {
    useMealStore.getState().saveFood('Oats', { calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9 });
    expect(useMealStore.getState().savedFoods.find((f) => f.name === 'Oats')?.per100g.calories).toBe(389);
    useMealStore.getState().saveFood('  oats ', { calories: 400, protein: 15, carbs: 60, fat: 8 });
    const oats = useMealStore.getState().savedFoods.filter((f) => f.name.toLowerCase() === 'oats');
    expect(oats).toHaveLength(1);
    expect(oats[0].per100g.calories).toBe(400);
  });

  it('removes a saved food', () => {
    useMealStore.getState().saveFood('Tofu', { calories: 76, protein: 8, carbs: 1.9, fat: 4.8 });
    const tofu = useMealStore.getState().savedFoods.find((f) => f.name === 'Tofu')!;
    useMealStore.getState().removeSavedFood(tofu.id);
    expect(useMealStore.getState().savedFoods.some((f) => f.name === 'Tofu')).toBe(false);
  });

  it('scales the starter foods to the usual portion', () => {
    const muesli = STARTER_FOODS.find((f) => f.name.includes('Muesli'))!;
    expect(scaleMacros(muesli.per100g, 50)).toEqual({
      calories: 190,
      protein: 5,
      carbs: 28,
      fat: 6,
    });
    const milk = STARTER_FOODS.find((f) => f.name.includes('Buffalo Milk'))!;
    expect(scaleMacros(milk.per100g, 250)).toEqual({
      calories: 223,
      protein: 9.3,
      carbs: 12.8,
      fat: 15,
    });
  });
});
