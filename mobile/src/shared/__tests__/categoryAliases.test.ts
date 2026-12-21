/**
 * getCategoryIcon / getCategoryColor aliases — history-only category names
 * ("Credit Card Bill", legacy "Investments"/"Utilities"…) must resolve to a
 * canonical glyph and colour instead of the dots fallback / hashed palette.
 */
import { getCategoryColor, getCategoryIcon } from '../categoryMap';

describe('category aliases', () => {
  it('gives Credit Card Bill the credit-card glyph', () => {
    expect(getCategoryIcon('Credit Card Bill')).toBe('credit-card');
    expect(getCategoryColor('Credit Card Bill')).toBe(getCategoryColor('Card Annual Charges'));
  });

  it('keeps exact canonical matches first', () => {
    expect(getCategoryIcon('Grocery')).toBe('basket');
    expect(getCategoryIcon('Food & Dining')).toBe('silverware-fork-knife');
  });

  it('resolves legacy names to a canonical entry', () => {
    expect(getCategoryIcon('Investments')).toBe(getCategoryIcon('Equity Investment'));
    expect(getCategoryIcon('Utilities')).toBe(getCategoryIcon('Bills & Recharge'));
    expect(getCategoryIcon('Housing')).toBe(getCategoryIcon('Rent'));
  });

  it('still falls back for genuinely unknown names', () => {
    expect(getCategoryIcon('Not A Real Category')).toBe('dots-horizontal');
    expect(getCategoryColor('Not A Real Category')).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});
