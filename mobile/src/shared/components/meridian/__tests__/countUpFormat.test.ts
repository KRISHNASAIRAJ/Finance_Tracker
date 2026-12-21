/**
 * formatCountValue — day counters are integers. The "Best Streak 15.99 days"
 * readout came from CountUp's two-decimal mid-animation values freezing a
 * hair short of the target; counters must render whole numbers that always
 * land exactly on the final value.
 */
import { formatCountValue } from '../CountUp';

describe('formatCountValue', () => {
  it('renders whole days with decimals=0', () => {
    expect(formatCountValue(16, 0)).toBe('16');
    expect(formatCountValue(15.99, 0)).toBe('16');
    expect(formatCountValue(0, 0)).toBe('0');
    expect(formatCountValue(1, 0)).toBe('1');
  });

  it('keeps two decimals by default for money-style values', () => {
    expect(formatCountValue(16, 2)).toBe('16.00');
    expect(formatCountValue(1234.5, 2)).toBe('1234.50');
    expect(formatCountValue(16)).toBe('16.00');
  });

  it('guards non-finite values', () => {
    expect(formatCountValue(NaN, 0)).toBe('0');
    expect(formatCountValue(Infinity, 2)).toBe('0');
  });
});
