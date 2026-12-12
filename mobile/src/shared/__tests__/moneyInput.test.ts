import { sanitizeMoneyInput, parseMoneyToPaise } from '../moneyInput';

describe('sanitizeMoneyInput', () => {
  it('strips Indian-format commas so pastes do not corrupt amounts', () => {
    expect(sanitizeMoneyInput('1,250.50')).toBe('1250.50');
    expect(sanitizeMoneyInput('₹1,00,000')).toBe('100000');
    expect(sanitizeMoneyInput('1 250')).toBe('1250');
  });

  it('keeps a single dot and at most 2 decimals', () => {
    expect(sanitizeMoneyInput('10.5.5')).toBe('10.55');
    expect(sanitizeMoneyInput('10.567')).toBe('10.56');
    expect(sanitizeMoneyInput('10.')).toBe('10.');
    expect(sanitizeMoneyInput('.5')).toBe('.5');
  });

  it('caps length at 12 chars', () => {
    expect(sanitizeMoneyInput('123456789012345678')).toHaveLength(12);
  });

  it('removes letters and symbols', () => {
    expect(sanitizeMoneyInput('abc')).toBe('');
    expect(sanitizeMoneyInput('-500')).toBe('500');
    expect(sanitizeMoneyInput('12a3b')).toBe('123');
  });
});

describe('parseMoneyToPaise', () => {
  it('parses formatted amounts to paise', () => {
    expect(parseMoneyToPaise('1,250.50')).toBe(125050);
    expect(parseMoneyToPaise('1250')).toBe(125000);
    expect(parseMoneyToPaise('0.99')).toBe(99);
    expect(parseMoneyToPaise('')).toBe(0);
    expect(parseMoneyToPaise('abc')).toBe(0);
  });
});
