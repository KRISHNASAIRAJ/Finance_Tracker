/**
 * categoryLearning — learns the user's own categorisation from history.
 *
 * There is no training step: the most recent transaction with the same name
 * IS the model. When the user re-tags "milk" from Others to Grocery, the next
 * "milk" starts as Grocery. The same last matching transaction supplies the
 * price, category and note suggestions.
 */
import type { Transaction } from './store';
import { autoDetectCategory } from '../../shared/categoryMap';

export interface NameSuggestion {
  /** Category of the last matching transaction. */
  category: string;
  /** Amount in paise, exactly as stored. */
  amountPaise: number;
  /** The note part after "name — ". */
  note: string;
  /** ISO date of the matching transaction. */
  date: string;
  /** How many transactions share this name. */
  count: number;
}

/** The name part of a transaction's notes ("Milk — from BigBasket" → "Milk"). */
export function transactionName(tx: Pick<Transaction, 'notes'>): string {
  return (tx.notes ?? '').split(' — ')[0].trim();
}

/** The note part of a transaction's notes ('' when there is none). */
export function transactionNote(tx: Pick<Transaction, 'notes'>): string {
  const full = tx.notes ?? '';
  return full.includes(' — ') ? full.split(' — ').slice(1).join(' — ').trim() : '';
}

/** Lowercase, punctuation collapsed to single spaces: "Milk 500ml!" → "milk 500ml". */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function inKind(tx: Transaction, kind: 'expense' | 'income'): boolean {
  return kind === 'income' ? tx.type === 'income' : tx.type !== 'income';
}

/**
 * The most recent transaction matching `name`.
 *
 * Exact normalized matches win over containment matches ("milk" matches
 * "milk 500ml"); ties inside the same score go to the newest date.
 */
export function lastMatchingTransaction(
  name: string,
  transactions: ReadonlyArray<Transaction>,
  kind: 'expense' | 'income' = 'expense',
): Transaction | null {
  const q = normalizeName(name);
  if (q.length < 2) return null;
  let best: Transaction | null = null;
  let bestScore = -1;
  let bestAt = -1;
  for (const tx of transactions) {
    if (!inKind(tx, kind)) continue;
    const candidate = normalizeName(transactionName(tx));
    if (!candidate) continue;
    let score = -1;
    if (candidate === q) {
      score = 2;
    } else if (q.length >= 3 && (` ${candidate} `.includes(` ${q} `) || ` ${q} `.includes(` ${candidate} `))) {
      score = 1;
    }
    if (score < 0) continue;
    const at = Date.parse(tx.date) || 0;
    if (score > bestScore || (score === bestScore && at > bestAt)) {
      best = tx;
      bestScore = score;
      bestAt = at;
    }
  }
  return best;
}

/** Price/category/note suggestion drawn from the last matching transaction. */
export function suggestForName(
  name: string,
  transactions: ReadonlyArray<Transaction>,
  kind: 'expense' | 'income' = 'expense',
): NameSuggestion | null {
  const tx = lastMatchingTransaction(name, transactions, kind);
  if (!tx) return null;
  const key = normalizeName(transactionName(tx));
  const count = transactions.filter((t) => normalizeName(transactionName(t)) === key).length;
  return {
    category: tx.category,
    amountPaise: tx.amount,
    note: transactionNote(tx),
    date: tx.date,
    count,
  };
}

/** The learned category for a name, or null when it was never used before. */
export function learnedCategory(
  name: string,
  transactions: ReadonlyArray<Transaction>,
  kind: 'expense' | 'income' = 'expense',
): string | null {
  return suggestForName(name, transactions, kind)?.category ?? null;
}

/**
 * The category for a captured payee: the user's own earlier categorisation
 * first (by merchant, then by UPI id), the keyword detector after it.
 */
export function detectCategoryFor(
  name: string | null | undefined,
  vpa: string | null | undefined,
  transactions: ReadonlyArray<Transaction>,
  kind: 'expense' | 'income' = 'expense',
): string {
  return (
    learnedCategoryFor(name, vpa, transactions, kind) ??
    autoDetectCategory(name ?? '', kind)
  );
}

/**
 * Learn by merchant AND by UPI id: a past transaction whose notes carry the
 * same VPA is the same payee even when the bank wrote a different name.
 * Only the user's own history is consulted.
 */
export function learnedCategoryFor(
  name: string | null | undefined,
  vpa: string | null | undefined,
  transactions: ReadonlyArray<Transaction>,
  kind: 'expense' | 'income' = 'expense',
): string | null {
  const byName = name ? learnedCategory(name, transactions, kind) : null;
  if (byName) return byName;
  if (!vpa) return null;
  const q = vpa.toLowerCase();
  const hits = transactions
    .filter((tx) => inKind(tx, kind) && (tx.notes ?? '').toLowerCase().includes(q))
    .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
  return hits[0]?.category ?? null;
}
