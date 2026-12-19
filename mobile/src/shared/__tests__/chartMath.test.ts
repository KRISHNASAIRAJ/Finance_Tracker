import { nearestIndexByX, toPoints } from '../components/meridian/chartMath';

describe('nearestIndexByX (chart scrubbing)', () => {
  const points = toPoints([10, 20, 30, 40], 300, 84, 8, 8); // x = 0,100,200,300

  it('maps touch x to the nearest point', () => {
    expect(nearestIndexByX(points, 0)).toBe(0);
    expect(nearestIndexByX(points, 49)).toBe(0);
    expect(nearestIndexByX(points, 51)).toBe(1);
    expect(nearestIndexByX(points, 149)).toBe(1);
    expect(nearestIndexByX(points, 151)).toBe(2);
    expect(nearestIndexByX(points, 300)).toBe(3);
  });

  it('clamps beyond both ends', () => {
    expect(nearestIndexByX(points, -50)).toBe(0);
    expect(nearestIndexByX(points, 9999)).toBe(3);
  });

  it('single point and empty series', () => {
    expect(nearestIndexByX(toPoints([5], 100, 50), 10)).toBe(0);
    expect(nearestIndexByX([], 10)).toBe(0);
  });
});
