/**
 * categoryLearning tests — the user's own history is the model.
 */
import type { Transaction } from '../store';
import {
  detectCategoryFor,
  lastMatchingTransaction,
  learnedCategory,
  learnedCategoryFor,
  normalizeName,
  suggestForName,
  transactionName,
  transactionNote,
} from '../categoryLearning';

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2),
  type: 'expense',
  amount: 3200,
  currency: 'INR',
  date: '2026-12-01T10:00:00.000Z',
  category: 'Others',
  source: 'manual',
  notes: 'Milk',
  ...over,
});

describe('categoryLearning', () => {
  it('normalizes names for matching', () => {
    expect(normalizeName('  Milk 500ml! ')).toBe('milk 500ml');
    expect(normalizeName('Big-Basket')).toBe('big basket');
  });

  it('splits the name and note parts', () => {
    const t = tx({ notes: 'Milk — from BigBasket' });
    expect(transactionName(t)).toBe('Milk');
    expect(transactionNote(t)).toBe('from BigBasket');
    expect(transactionNote(tx({ notes: 'Milk' }))).toBe('');
  });

  it('learns the category of the most recent matching transaction', () => {
    const history = [
      tx({ notes: 'Milk', category: 'Others', date: '2026-11-01T10:00:00.000Z' }),
      // The user re-tagged the latest milk entry to Grocery.
      tx({ notes: 'Milk', category: 'Grocery', date: '2026-12-10T10:00:00.000Z' }),
      tx({ notes: 'Petrol', category: 'Fuel', date: '2026-12-11T10:00:00.000Z' }),
    ];
    expect(learnedCategory('milk', history)).toBe('Grocery');
    expect(learnedCategory('MILK', history)).toBe('Grocery');
  });

  it('matches containment so "milk 500ml" reuses the "milk" history', () => {
    const history = [tx({ notes: 'Milk', category: 'Grocery' })];
    expect(learnedCategory('milk 500ml', history)).toBe('Grocery');
    expect(learnedCategory('mil', history)).toBeNull(); // too short to guess
  });

  it('learns a payee from its UPI id when the bank writes another name', () => {
    const history = [
      tx({ notes: 'SWIGGY', category: 'Food & Dining', date: '2026-11-01T10:00:00.000Z' }),
      tx({ notes: 'Fermi Store', category: 'Shopping', date: '2026-12-01T10:00:00.000Z' }),
      // The same shop later arrives as a UPI transfer.
      tx({ notes: 'fermi@ybl', category: 'Shopping', date: '2026-12-10T10:00:00.000Z' }),
    ];
    expect(learnedCategoryFor('Fermi Store', null, history)).toBe('Shopping');
    // The VPA matches the stored note even when the display name is unknown.
    expect(learnedCategoryFor(null, 'fermi@ybl', history)).toBe('Shopping');
    expect(learnedCategoryFor(null, 'nobody@ybl', history)).toBeNull();
  });

  it('prefers an exact match over a containment match', () => {
    const history = [
      tx({ notes: 'Milk', category: 'Grocery' }),
      tx({ notes: 'Milk Powder', category: 'Food & Dining', date: '2026-12-12T10:00:00.000Z' }),
    ];
    expect(learnedCategory('milk powder', history)).toBe('Food & Dining');
    expect(learnedCategory('milk', history)).toBe('Grocery');
  });

  it('never mixes income and expense history', () => {
    const history = [tx({ notes: 'Refund', category: 'Shopping', type: 'income' })];
    expect(learnedCategory('refund', history, 'expense')).toBeNull();
    expect(learnedCategory('refund', history, 'income')).toBe('Shopping');
  });

  it('suggests the last price, category and note', () => {
    const history = [
      tx({ notes: 'Milk — from BigBasket', category: 'Grocery', amount: 3250, date: '2026-12-10T10:00:00.000Z' }),
      tx({ notes: 'Milk', category: 'Grocery', amount: 3000, date: '2026-11-10T10:00:00.000Z' }),
    ];
    const s = suggestForName('milk', history);
    expect(s).not.toBeNull();
    expect(s?.category).toBe('Grocery');
    expect(s?.amountPaise).toBe(3250);
    expect(s?.note).toBe('from BigBasket');
    expect(s?.count).toBe(2);
  });

  it('returns null without history', () => {
    expect(suggestForName('milk', [])).toBeNull();
    expect(lastMatchingTransaction('milk', [tx({ notes: 'Bread' })])).toBeNull();
  });

  it('detects a captured payee: history first, keywords after', () => {
    const history = [
      tx({ notes: 'Fermi Store', category: 'Shopping', date: '2026-12-01T10:00:00.000Z' }),
    ];
    // The user's own tag for this merchant wins.
    expect(detectCategoryFor('Fermi Store', null, history)).toBe('Shopping');
    // A UPI id found in past notes is the same payee.
    const vpaHistory = [tx({ notes: 'fermi@ybl', category: 'Shopping' })];
    expect(detectCategoryFor('MISO', 'fermi@ybl', vpaHistory)).toBe('Shopping');
    // No history: the keyword detector decides, never the card name.
    expect(detectCategoryFor('SWIGGY', null, [])).toBe('Food & Dining');
    expect(detectCategoryFor('Icecream', null, [])).toBe('Food & Dining');
    expect(detectCategoryFor('Snackbite', null, [])).toBe('Food & Dining');
    expect(detectCategoryFor('Miso', null, [])).toBe('Others');
    expect(detectCategoryFor('Slice', null, [])).toBe('Others');
  });
});
