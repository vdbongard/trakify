import { toSeasonId } from './toShowId';

describe('toShowId helpers', () => {
  describe('toSeasonId', () => {
    it('should create compound season ID string', () => {
      expect(toSeasonId(123, 2)).toBe('123-2');
    });
  });
});
