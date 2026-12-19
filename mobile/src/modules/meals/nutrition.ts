/**
 * nutrition.ts - the maths between a nutrition label and a plate.
 *
 * A label is written per 100 g (or per serving); what matters for the day is
 * how much was eaten. Everything here is pure so the confirm sheet, the saved
 * food list and the meal logger all round the same way.
 */

export interface MacroSet {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export const EMPTY_MACROS: MacroSet = { calories: 0, protein: 0, carbs: 0, fat: 0 };

/** kcal to a whole number, grams to one decimal. */
export function roundMacros(m: MacroSet): MacroSet {
  const round1 = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 10) / 10;
  return {
    calories: Math.round(Number.isFinite(m.calories) ? m.calories : 0),
    protein: round1(m.protein),
    carbs: round1(m.carbs),
    fat: round1(m.fat),
  };
}

/** What `grams` of a food costs, from its per-100g values. */
export function scaleMacros(per100g: MacroSet, grams: number): MacroSet {
  const g = Number.isFinite(grams) && grams > 0 ? grams : 0;
  const f = g / 100;
  return roundMacros({
    calories: per100g.calories * f,
    protein: per100g.protein * f,
    carbs: per100g.carbs * f,
    fat: per100g.fat * f,
  });
}

/** The per-100g values behind a portion (scaleMacros inverted). */
export function per100gFrom(macros: MacroSet, grams: number): MacroSet {
  if (!Number.isFinite(grams) || grams <= 0) return roundMacros(macros);
  const f = 100 / grams;
  return roundMacros({
    calories: macros.calories * f,
    protein: macros.protein * f,
    carbs: macros.carbs * f,
    fat: macros.fat * f,
  });
}

/**
 * The grams in a quantity string: "200g" → 200, "1 cup (240 ml)" → 240,
 * "2 rotis" → null (no weight to scale by).
 */
export function gramsFromQuantity(quantity: string): number | null {
  const q = (quantity ?? '').toLowerCase();
  const m = /(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams|ml|millilitres?)\b/.exec(q);
  return m ? parseFloat(m[1]) : null;
}

/** What one label line said. */
export interface LabelReading {
  /** Values per 100 g/ml, when they could be derived. */
  per100g: MacroSet | null;
  /** Values as printed for one serving. */
  serving: MacroSet | null;
  /** The serving size in grams/ml, when the label states it. */
  servingGrams: number | null;
}

function firstNumber(text: string, re: RegExp): number | null {
  const m = re.exec(text);
  return m ? parseFloat(m[1]) : null;
}

/** Energy: kcal wins, else kJ converted. */
function energyFrom(t: string): number | null {
  const kcal = /(\d+(?:\.\d+)?)\s*kcal/.exec(t);
  if (kcal) return parseFloat(kcal[1]);
  const kj = /(\d+(?:\.\d+)?)\s*kj/.exec(t);
  return kj ? parseFloat(kj[1]) / 4.184 : null;
}

/** The fat line, skipping the saturated / trans / mono / poly sub-lines. */
function fatFrom(t: string): number | null {
  const re = /fat[^0-9]{0,14}(\d+(?:\.\d+)?)/g;
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const before = t.slice(Math.max(0, m.index - 26), m.index);
    if (/saturat|trans|poly|mono|unsaturat/.test(before)) continue;
    return parseFloat(m[1]);
  }
  return null;
}

/**
 * Read a nutrition label's text into macros. Handles the common Indian label
 * shapes: "per 100 g" tables, "per serving (30 g)" tables, kcal or kJ energy,
 * and "Serving size 30 g" written above the table.
 */
export function parseNutritionLabel(text: string): LabelReading {
  const t = (text ?? '').toLowerCase().replace(/½/g, '0.5').replace(/\s+/g, ' ');
  const calories = energyFrom(t);
  const protein = firstNumber(t, /protein[^0-9]{0,16}(\d+(?:\.\d+)?)/);
  const carbs = firstNumber(t, /(?:carbohydrates?|carbs?|total\s+carb)[^0-9]{0,16}(\d+(?:\.\d+)?)/);
  const fat = fatFrom(t);
  const hasAny = calories != null || protein != null || carbs != null || fat != null;
  const serving = {
    calories: calories ?? 0,
    protein: protein ?? 0,
    carbs: carbs ?? 0,
    fat: fat ?? 0,
  };

  // The serving weight: "serving size 30 g" or "per serving (30 g)".
  const srv =
    /serv(?:ing)?[^0-9]{0,26}(\d+(?:\.\d+)?)\s*(?:g|gm|grams?|ml)\b/.exec(t) ??
    /per\s+(?:serving\s*\(?\s*)?(\d+(?:\.\d+)?)\s*(?:g|gm|grams?|ml)\b/.exec(t);
  const servingGrams = srv ? parseFloat(srv[1]) : null;
  const printedPer100 = /per\s*100\s*(?:g|gm|grams?|ml)?\b/.test(t);

  let per100g: MacroSet | null = null;
  if (hasAny && printedPer100) per100g = roundMacros(serving);
  else if (hasAny && servingGrams) per100g = per100gFrom(serving, servingGrams);

  return { per100g, serving: hasAny ? roundMacros(serving) : null, servingGrams };
}
