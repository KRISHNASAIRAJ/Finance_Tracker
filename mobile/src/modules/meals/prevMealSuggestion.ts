/**
 * prevMealSuggestion — "what did you eat last time for this meal?" while
 * entering a new day's meal.
 *
 * Looks back up to 7 days from the entry date for the most recent entry of
 * the SAME meal type and turns its items into a ready-to-submit description
 * ("2 rotis, 1 bowl dal tadka, paneer curry (150g)"). One tap fills the
 * describe field; the user edits and submits as usual. Pure and offline —
 * it only reads the local log the user already has.
 */
import type { MealLogEntry } from './store';
import { addDays, formatDate } from '../../shared/istDate';

export interface PreviousMealSuggestion {
  /** The YYYY-MM-DD the suggestion comes from. */
  dateStr: string;
  /** "Yesterday" for the immediately previous day, else e.g. "Mon, 8 Dec". */
  label: string;
  /** "quantity name" for each item, comma-joined — ready to submit as-is. */
  description: string;
  calories: number;
  protein: number;
  itemCount: number;
}

const LOOKBACK_DAYS = 7;

/** "2 rotis, dal tadka (1 bowl)" — quantity first when present. */
export function buildMealDescription(
  items: Array<{ name: string; quantity?: string }>
): string {
  return items
    .filter((i) => i.name?.trim())
    .map((i) => {
      const qty = (i.quantity || '').trim();
      return qty ? `${qty} ${i.name.trim()}` : i.name.trim();
    })
    .join(', ');
}

export function findPreviousMealSuggestion(
  entries: MealLogEntry[],
  entryDateStr: string,
  mealType: string
): PreviousMealSuggestion | null {
  if (!Array.isArray(entries) || !entryDateStr || !mealType) return null;
  for (let offset = 1; offset <= LOOKBACK_DAYS; offset++) {
    const dateStr = addDays(entryDateStr, -offset);
    const dayEntries = entries.filter(
      (e) => e.date?.slice(0, 10) === dateStr && e.mealType === mealType
    );
    const items = dayEntries.flatMap((e) => e.items || []).filter((i) => i.name?.trim());
    if (items.length === 0) continue;
    return {
      dateStr,
      label: offset === 1 ? 'Yesterday' : formatDate(dateStr),
      description: buildMealDescription(items),
      calories: Math.round(items.reduce((s, i) => s + (i.calories || 0), 0)),
      protein: Math.round(items.reduce((s, i) => s + (i.protein || 0), 0)),
      itemCount: items.length,
    };
  }
  return null;
}
