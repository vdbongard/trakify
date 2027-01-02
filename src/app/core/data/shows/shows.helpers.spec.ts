import { isNextEpisodeOrLater } from './shows.helpers';
import { Episode } from '@type/trakt/episode';
import { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';

describe('shows helper', () => {
  describe('isNextEpisodeOrLater', () => {
    it('should return false if there is no next episode progress', () => {
      const showProgress = {} as ShowProgress;
      const episode = { season: 1, number: 1 } as Episode;
      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(false);
    });

    it('should return true if it is directly the next episode', () => {
      const showProgress = { next_episode: { ids: { trakt: 123 } } } as unknown as ShowProgress;
      const episode = { ids: { trakt: 123 }, season: 1, number: 2 } as Episode;
      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(true);
    });

    it('should return true when episode is later in same season', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 1 }, season: 1, number: 2 },
      } as unknown as ShowProgress;
      const episode = { ids: { trakt: 2 }, season: 1, number: 3 } as Episode;

      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(true);
    });

    it('should return true when episode is in later season', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 1 }, season: 1, number: 10 },
      } as unknown as ShowProgress;
      const episode = { ids: { trakt: 2 }, season: 2, number: 1 } as Episode;

      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(true);
    });

    it('should return false when episode is earlier than next episode', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 1 }, season: 2, number: 5 },
      } as unknown as ShowProgress;
      const episode = { ids: { trakt: 2 }, season: 2, number: 4 } as Episode;

      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(false);
    });

    it('should accept overview compact progress', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 1 }, season: 1, number: 3 },
      } as unknown as ShowProgressCompact;
      const episode = { ids: { trakt: 2 }, season: 1, number: 4 } as Episode;

      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(true);
    });

    it('should match by season and number when ids differ (locally advanced next episode)', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 0 }, season: 1, number: 3 },
      } as unknown as ShowProgressCompact;
      const episode = { ids: { trakt: 999 }, season: 1, number: 3 } as Episode;

      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(true);
    });
  });
});
