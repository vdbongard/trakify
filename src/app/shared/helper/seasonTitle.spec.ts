import { seasonTitle } from './seasonTitle';

describe('seasonTitle', () => {
  it('should return Specials for season 0 with no title', () => {
    expect(seasonTitle(0, null)).toBe('Specials');
    expect(seasonTitle('0', undefined)).toBe('Specials');
  });

  it('should append season number if title does not include "Season"', () => {
    expect(seasonTitle(1, 'The Beginning')).toBe('The Beginning - Season 1');
    expect(seasonTitle(5, 'Final Chapter')).toBe('Final Chapter - Season 5');
  });
});
