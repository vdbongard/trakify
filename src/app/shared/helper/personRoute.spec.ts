import {
  buildPersonNavigationState,
  getPersonRoute,
  getPersonTransitionKey,
  parsePersonUrl,
  parseShowSlugFromUrl,
} from './personRoute';

describe('personRoute helpers', () => {
  it('builds internal person route preferring Trakt slug over TMDB fallback', () => {
    expect(getPersonRoute(8691, 'zoe-saldana')).toBe('/people/zoe-saldana');
    expect(getPersonRoute(8691)).toBe('/people/tmdb/8691');
  });

  it('builds transition keys consistently for slug and TMDB routes', () => {
    expect(getPersonTransitionKey(8691, 'zoe-saldana')).toBe('zoe-saldana');
    expect(getPersonTransitionKey(8691)).toBe('tmdb-8691');
    expect(getPersonTransitionKey(null)).toBe('');
  });

  it('builds navigation state with back URL and preview', () => {
    expect(
      buildPersonNavigationState('/shows/s/lioness', {
        name: 'Zoe Saldaña',
        tmdbId: 8691,
      }),
    ).toEqual({
      back: '/shows/s/lioness',
      personPreview: { name: 'Zoe Saldaña', tmdbId: 8691 },
      transitionIntent: 'person',
    });
  });

  it('parses person slug and TMDB id URLs', () => {
    expect(parsePersonUrl('/people/zoe-saldana')).toEqual({ slug: 'zoe-saldana' });
    expect(parsePersonUrl('/people/zoe-saldana#artwork=profile')).toEqual({ slug: 'zoe-saldana' });
    expect(parsePersonUrl('/people/tmdb/8691')).toEqual({ tmdbId: 8691 });
    expect(parsePersonUrl('/shows/s/lioness')).toBeUndefined();
  });

  it('parses show slug from Show page URLs', () => {
    expect(parseShowSlugFromUrl('/shows/s/the-wire')).toBe('the-wire');
    expect(parseShowSlugFromUrl('/shows/s/the-wire?foo=1')).toBe('the-wire');
    expect(parseShowSlugFromUrl('/shows/progress')).toBeUndefined();
  });
});
