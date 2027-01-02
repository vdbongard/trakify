import {
  buildPersonNavigationState,
  getPersonRoute,
  getPersonTransitionKey,
  parsePersonUrl,
} from './person-route';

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
});
