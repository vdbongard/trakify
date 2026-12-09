import { getShowId, getShowWithEpisodeId } from './IdGetters';
import { Show, EpisodeFull } from '@type/Trakt';

describe('IdGetters', () => {
  describe('getShowId', () => {
    it('should return show- when show is undefined or has no slug', () => {
      expect(getShowId(undefined)).toBe('show-');
      expect(getShowId({ ids: {} } as unknown as Show)).toBe('show-');
    });
  });

  describe('getShowWithEpisodeId', () => {
    it('should handle undefined show or episode gracefully', () => {
      const show = { ids: { slug: 'breaking-bad' } } as unknown as Show;
      const episode = { ids: { trakt: 12345 } } as unknown as EpisodeFull;

      expect(getShowWithEpisodeId(undefined, episode)).toBe('show-12345');
      expect(getShowWithEpisodeId(show, undefined)).toBe('show-breaking-bad');
      expect(getShowWithEpisodeId(undefined, undefined)).toBe('show-');
    });
  });
});
