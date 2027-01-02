import { parseShowSlugFromUrl } from './show-route';

describe('showRoute helpers', () => {
  it('parses show slug from Show page URLs only', () => {
    expect(parseShowSlugFromUrl('/shows/s/the-wire')).toBe('the-wire');
    expect(parseShowSlugFromUrl('/shows/s/the-wire?foo=1')).toBe('the-wire');
    expect(parseShowSlugFromUrl('/shows/s/the-wire#artwork=poster')).toBe('the-wire');
    expect(parseShowSlugFromUrl('/shows/s/the-wire/season/1')).toBeUndefined();
    expect(parseShowSlugFromUrl('/shows/progress')).toBeUndefined();
    expect(parseShowSlugFromUrl(undefined)).toBeUndefined();
  });
});
