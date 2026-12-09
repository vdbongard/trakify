import { clamp } from './clamp';

describe('clamp', () => {
  it('should return value if value is between min and max', () => {
    expect(clamp(7, 5, 10)).toBe(7);
    expect(clamp(0, -5, 5)).toBe(0);
  });
});
