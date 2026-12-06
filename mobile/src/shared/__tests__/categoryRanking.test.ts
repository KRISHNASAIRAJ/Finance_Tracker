/**
 * rankCategoriesByUsage — most-used transaction categories first.
 */
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, rankCategoriesByUsage } from '../categoryMap';

describe('rankCategoriesByUsage', () => {
  it('puts the most frequently used expense categories first', () => {
    const txs = [
      { category: 'Food & Dining', type: 'expense' },
      { category: 'Food & Dining', type: 'expense' },
      { category: 'Food & Dining', type: 'expense' },
      { category: 'Fuel', type: 'fuel_purchase' },
      { category: 'Fuel', type: 'fuel_purchase' },
      { category: 'Travel', type: 'expense' },
    ];
    const ranked = rankCategoriesByUsage(EXPENSE_CATEGORIES, txs, 'expense');
    expect(ranked.slice(0, 3).map((c) => c.name)).toEqual(['Food & Dining', 'Fuel', 'Travel']);
  });

  it('keeps canonical order for ties and unused categories', () => {
    const ranked = rankCategoriesByUsage(EXPENSE_CATEGORIES, [], 'expense');
    expect(ranked.map((c) => c.name)).toEqual(EXPENSE_CATEGORIES.map((c) => c.name));
  });

  it('matches category names case-insensitively', () => {
    const txs = [
      { category: 'grocery', type: 'expense' },
      { category: 'GROCERY', type: 'expense' },
    ];
    const ranked = rankCategoriesByUsage(EXPENSE_CATEGORIES, txs, 'expense');
    expect(ranked[0].name).toBe('Grocery');
  });

  it('separates income usage from expense usage', () => {
    const txs = [
      { category: 'Salary', type: 'income' },
      { category: 'Salary', type: 'income' },
      { category: 'Freelance', type: 'income' },
      { category: 'Food & Dining', type: 'expense' },
    ];
    const income = rankCategoriesByUsage(INCOME_CATEGORIES, txs, 'income');
    expect(income.slice(0, 2).map((c) => c.name)).toEqual(['Salary', 'Freelance']);

    // The expense that shares no name with income categories must not leak in.
    const expenseRanked = rankCategoriesByUsage(EXPENSE_CATEGORIES, txs, 'expense');
    expect(expenseRanked[0].name).toBe('Food & Dining');
  });

  it('ignores transactions without a category', () => {
    const txs = [{ type: 'expense' }, { category: null, type: 'expense' }, { category: 'OTT', type: 'expense' }];
    const ranked = rankCategoriesByUsage(EXPENSE_CATEGORIES, txs as never[], 'expense');
    expect(ranked[0].name).toBe('OTT');
  });
});
