import { sum } from './sum';

describe('sum', () => {
  it('should return 0 for undefined or empty array', () => {
    expect(sum(undefined)).toBe(0);
    expect(sum([])).toBe(0);
  });
});
