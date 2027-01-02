import type { PersonPreview } from '@type/Person';
import type { TmdbPerson } from '@type/tmdb/person';
import type { PersonFull } from '@type/trakt/person';
import {
  buildPersonLinks,
  calculateAge,
  formatHeightMeters,
  matchingPersonPreview,
} from './person-details.helpers';

describe('person-details.helpers', () => {
  describe('calculateAge', () => {
    it('calculates current age accounting for whether birthday has passed this year', () => {
      const referenceDate = new Date(2026, 5, 18); // June 18, 2026
      expect(calculateAge('1978-06-19', undefined, referenceDate)).toBe(47);
      expect(calculateAge('1978-06-18', undefined, referenceDate)).toBe(48);
    });

    it('calculates age at death when deathday is provided', () => {
      expect(calculateAge('1950-03-10', '2020-03-09')).toBe(69);
      expect(calculateAge('1950-03-10', '2020-03-10')).toBe(70);
    });

    it('returns undefined for missing or malformed dates', () => {
      expect(calculateAge(null)).toBeUndefined();
      expect(calculateAge('')).toBeUndefined();
      expect(calculateAge('not-a-date')).toBeUndefined();
    });
  });

  describe('formatHeightMeters', () => {
    it('formats height in centimeters to meters with two decimals', () => {
      expect(formatHeightMeters(177.8000030517578)).toBe('1.78 m');
      expect(formatHeightMeters(180)).toBe('1.80 m');
    });

    it('returns undefined for missing or non-positive values', () => {
      expect(formatHeightMeters(null)).toBeUndefined();
      expect(formatHeightMeters(0)).toBeUndefined();
      expect(formatHeightMeters(-10)).toBeUndefined();
    });
  });

  describe('buildPersonLinks', () => {
    it('orders Trakt first, followed by TMDB, IMDb, Homepage, Wikipedia, and social links', () => {
      const traktPerson: PersonFull = {
        name: 'Zoe Saldaña',
        ids: { trakt: 100, slug: 'zoe-saldana', imdb: 'nm0757855', tmdb: 8691 },
        homepage: 'https://example.com/zoe',
        social_ids: {
          wikipedia: 'https://en.wikipedia.org/wiki/Zoe_Salda%C3%B1a',
          instagram: 'zoesaldana',
          twitter: 'zoesaldana',
          facebook: 'ZoeSaldana',
        },
      };
      const tmdbPerson: TmdbPerson = {
        id: 8691,
        name: 'Zoe Saldaña',
        external_ids: {
          imdb_id: 'nm0757855',
          instagram_id: 'zoesaldana_tmdb',
          twitter_id: null,
          facebook_id: null,
        },
      };

      const links = buildPersonLinks(traktPerson, tmdbPerson);

      expect(links).toEqual([
        { label: 'Trakt', href: 'https://app.trakt.tv/people/zoe-saldana' },
        { label: 'TMDB', href: 'https://www.themoviedb.org/person/8691' },
        { label: 'IMDb', href: 'https://www.imdb.com/name/nm0757855' },
        { label: 'Homepage', href: 'https://example.com/zoe' },
        { label: 'Wikipedia', href: 'https://en.wikipedia.org/wiki/Zoe_Salda%C3%B1a' },
        { label: 'Instagram', href: 'https://www.instagram.com/zoesaldana' },
        { label: 'Twitter', href: 'https://www.twitter.com/zoesaldana' },
        { label: 'Facebook', href: 'https://www.facebook.com/ZoeSaldana' },
      ]);
    });

    it('falls back to TMDB external ids and ignores non-http homepage URLs', () => {
      const tmdbPerson: TmdbPerson = {
        id: 42,
        name: 'TMDB Only',
        homepage: 'javascript:alert(1)',
        external_ids: {
          imdb_id: 'nm0000042',
          instagram_id: 'tmdbonly',
        },
      };

      expect(buildPersonLinks(undefined, tmdbPerson)).toEqual([
        { label: 'TMDB', href: 'https://www.themoviedb.org/person/42' },
        { label: 'IMDb', href: 'https://www.imdb.com/name/nm0000042' },
        { label: 'Instagram', href: 'https://www.instagram.com/tmdbonly' },
      ]);

      expect(
        buildPersonLinks(
          {
            name: 'Fallback Homepage',
            ids: { trakt: 1, slug: 'fallback-homepage', tmdb: 42 },
            homepage: 'not-a-valid-url',
          },
          { ...tmdbPerson, homepage: 'https://valid-tmdb.example.com' },
        ),
      ).toContainEqual({ label: 'Homepage', href: 'https://valid-tmdb.example.com/' });
    });
  });

  describe('matchingPersonPreview', () => {
    const preview: PersonPreview = {
      name: 'Zoe Saldaña',
      slug: 'zoe-saldana',
      tmdbId: 8691,
      profilePath: '/zoe.jpg',
    };

    it('matches by Trakt slug or TMDB id', () => {
      expect(matchingPersonPreview(preview, 'zoe-saldana', undefined)).toBe(preview);
      expect(matchingPersonPreview(preview, '', 8691)).toBe(preview);
      expect(matchingPersonPreview(preview, 'other-person', undefined)).toBeUndefined();
      expect(matchingPersonPreview(preview, '', 9999)).toBeUndefined();
    });
  });
});
