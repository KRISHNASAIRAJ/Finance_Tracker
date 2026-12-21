/**
 * Editing the items of a logged meal: a saved food and a weight is all it
 * takes to rebalance an item's calories and macros.
 */
import type { MealFoodItem, SavedFood } from './store';
import { gramsFromQuantity, scaleMacros } from './nutrition';

/** The saved per-100 fact for a food name (case-insensitive), if any. */
export function savedFoodFor(name: string, savedFoods: SavedFood[]): SavedFood | undefined {
  const key = name.trim().toLowerCase();
  if (!key) return undefined;
  return savedFoods.find((f) => f.name.trim().toLowerCase() === key);
}

/**
 * An item whose macros follow its weight: when the food is known (saved, or
 * carrying its own per-100 values) and the quantity parses to grams, the
 * calories and macros are recomputed. Anything else is returned untouched.
 */
export function rebalanceItem(item: MealFoodItem, savedFoods: SavedFood[]): MealFoodItem {
  const per100g = savedFoodFor(item.name, savedFoods)?.per100g ?? item.per100g;
  const grams = gramsFromQuantity(item.quantity);
  if (!per100g || grams == null) return item;
  return { ...item, per100g, ...scaleMacros(per100g, grams) };
}
