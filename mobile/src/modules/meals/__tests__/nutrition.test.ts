/**
 * nutrition tests - the label-to-plate maths and the label text reader.
 */
import {
  gramsFromQuantity,
  parseNutritionLabel,
  per100gFrom,
  scaleMacros,
} from '../nutrition';

const PER_100 = { calories: 450, protein: 12, carbs: 60, fat: 20 };

describe('scaleMacros', () => {
  it('scales by weight', () => {
    expect(scaleMacros(PER_100, 100)).toEqual(PER_100);
    expect(scaleMacros(PER_100, 45)).toEqual({ calories: 203, protein: 5.4, carbs: 27, fat: 9 });
  });

  it('is zero for a zero or invalid weight', () => {
    const zero = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    expect(scaleMacros(PER_100, 0)).toEqual(zero);
    expect(scaleMacros(PER_100, NaN)).toEqual(zero);
    expect(scaleMacros(PER_100, -50)).toEqual(zero);
  });
});

describe('per100gFrom', () => {
  it('inverts scaleMacros', () => {
    expect(per100gFrom({ calories: 203, protein: 5.4, carbs: 27, fat: 9 }, 45)).toEqual({
      calories: 451,
      protein: 12,
      carbs: 60,
      fat: 20,
    });
  });

  it('returns the values unchanged without a weight', () => {
    expect(per100gFrom(PER_100, 0)).toEqual(PER_100);
  });
});

describe('gramsFromQuantity', () => {
  it('reads a weight out of a quantity', () => {
    expect(gramsFromQuantity('200g')).toBe(200);
    expect(gramsFromQuantity('1 cup (240 ml)')).toBe(240);
    expect(gramsFromQuantity('30 grams')).toBe(30);
  });

  it('is null when the quantity carries no weight', () => {
    expect(gramsFromQuantity('2 rotis')).toBeNull();
    expect(gramsFromQuantity('')).toBeNull();
  });
});

describe('parseNutritionLabel', () => {
  it('reads a per-100 g table', () => {
    const r = parseNutritionLabel(
      'Nutrition Information per 100 g: Energy 450 kcal, Protein 12 g, Carbohydrate 60 g, Total Fat 20 g',
    );
    expect(r.per100g).toEqual(PER_100);
  });

  it('converts a per-serving table using the serving size', () => {
    const r = parseNutritionLabel(
      'Serving size 30 g. Per serving: Energy 135 kcal, Protein 3.6 g, Carbohydrate 18 g, Fat 6 g',
    );
    expect(r.servingGrams).toBe(30);
    expect(r.per100g).toEqual(PER_100);
  });

  it('converts kJ energy and skips the saturated-fat line', () => {
    const r = parseNutritionLabel(
      'per 100g Energy 1880 kJ Protein 5 g Carbohydrate 20 g Fat 10 g of which saturated fat 4 g',
    );
    expect(r.per100g?.calories).toBe(449);
    expect(r.per100g?.fat).toBe(10);
    expect(r.per100g?.protein).toBe(5);
  });

  it('returns no per-100g values without a basis', () => {
    const r = parseNutritionLabel('Energy 120 kcal Protein 4 g');
    expect(r.per100g).toBeNull();
    expect(r.serving).toEqual({ calories: 120, protein: 4, carbs: 0, fat: 0 });
  });

  it('reads an Indian label written in one line', () => {
    const r = parseNutritionLabel(
      'Per 100 g (approx.): Energy 512 kcal, Protein 7.3 g, Carbohydrate 52.6 g, Total Fat 26.7 g',
    );
    expect(r.per100g).toEqual({ calories: 512, protein: 7.3, carbs: 52.6, fat: 26.7 });
  });
});
