import { getShowId, getShowWithEpisodeId } from './id-getters';
import { EpisodeFull } from '@type/trakt/episode';
import { Show } from '@type/trakt/show';

describe('IdGetters', () => {
  describe('getShowId', () => {
    it('should return show-slug when show has slug', () => {
      const show = { ids: { slug: 'breaking-bad' } } as unknown as Show;
      expect(getShowId(show)).toBe('show-breaking-bad');
    });

    it('should return show- when show is undefined or has no slug', () => {
      expect(getShowId(undefined)).toBe('show-');
      expect(getShowId({ ids: {} } as unknown as Show)).toBe('show-');
    });
  });

  describe('getShowWithEpisodeId', () => {
    it('should return show-slug-episode-trakt when both exist', () => {
      const show = { ids: { slug: 'breaking-bad' } } as unknown as Show;
      const episode = { ids: { trakt: 12345 } } as unknown as EpisodeFull;
      expect(getShowWithEpisodeId(show, episode)).toBe('show-breaking-bad12345');
    });

    it('should handle undefined show or episode gracefully', () => {
      const show = { ids: { slug: 'breaking-bad' } } as unknown as Show;
      const episode = { ids: { trakt: 12345 } } as unknown as EpisodeFull;

      expect(getShowWithEpisodeId(undefined, episode)).toBe('show-12345');
      expect(getShowWithEpisodeId(show, undefined)).toBe('show-breaking-bad');
      expect(getShowWithEpisodeId(undefined, undefined)).toBe('show-');
    });
  });
});
