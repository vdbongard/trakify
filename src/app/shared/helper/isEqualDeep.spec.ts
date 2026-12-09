import { isEqualDeep } from './isEqualDeep';

describe('isEqualDeep', () => {
  it('should return true for arrays with same elements in different orders', () => {
    expect(isEqualDeep([1, 2, 3], [3, 2, 1])).toBe(true);
  });
});
