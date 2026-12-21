/**
 * The shares of a shared spend: what each person owes and what is left for me.
 *
 * Amount fields are ₹ text. While none is filled in, the amount is split
 * evenly between the picked people - so "for someone else" starts with 0 for
 * me, not the whole bill. Once anything is typed, the typed amounts are used
 * and blank ones are 0.
 */
export interface SplitShareInput {
  person: string;
  amountInput: string;
}

export interface ResolvedSplitShare {
  person: string;
  amountPaise: number;
}

export interface ResolvedSplit {
  shares: ResolvedSplitShare[];
  /** The part of the amount that is still mine. */
  mySharePaise: number;
  /** The people's shares add up to more than the amount. */
  over: boolean;
}

/** ₹ text ("1,234.5") to paise; anything unparseable is 0. */
export function parseRupees(text: string): number {
  const n = parseFloat(text.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/** The amount split evenly, in paise, with the odd paise on the first rows. */
export function evenSplit(totalPaise: number, count: number): number[] {
  if (count <= 0) return [];
  const total = Math.max(0, Math.round(totalPaise));
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function resolveSplit(totalPaise: number, rows: SplitShareInput[]): ResolvedSplit {
  const picked = rows.filter((r) => r.person.trim());
  const total = Math.max(0, Math.round(totalPaise));
  const anyTyped = picked.some((r) => parseRupees(r.amountInput) > 0);
  const even = anyTyped ? [] : evenSplit(total, picked.length);
  const shares = picked
    .map((r, i) => ({
      person: r.person.trim(),
      amountPaise: anyTyped ? parseRupees(r.amountInput) : (even[i] ?? 0),
    }))
    .filter((s) => s.amountPaise > 0);
  const owed = shares.reduce((sum, s) => sum + s.amountPaise, 0);
  return {
    shares,
    mySharePaise: Math.max(0, total - owed),
    over: owed > total,
  };
}
