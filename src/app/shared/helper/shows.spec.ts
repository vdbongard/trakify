import { isShowFiltered, sortShows, isNextEpisodeOrLater } from './shows';
import { Filter, Sort, SortOptions } from '@type/Enum';
import { Config } from '@type/Config';
import { Episode, EpisodeFull, Show, ShowProgress, ShowProgressCompact } from '@type/Trakt';
import { ShowInfo } from '@type/Show';
import { toEpisodeId } from './toShowId';

function createShow(id: number, title = `Show ${id}`): Show {
  return {
    title,
    year: 2020,
    ids: {
      trakt: id,
      slug: `show-${id}`,
      tmdb: id,
      tvdb: id,
      tvrage: id,
      imdb: `tt${id}`,
    },
  };
}

function createShowInfo(id: number, title?: string): ShowInfo {
  return {
    show: createShow(id, title),
  } as ShowInfo;
}

function createEpisodeFull(
  showId: number,
  season: number,
  number: number,
  firstAired?: string,
): EpisodeFull {
  return {
    ids: {
      trakt: Number(`${showId}${season}${number}`),
      tmdb: Number(`${showId}${season}${number}`),
      tvdb: Number(`${showId}${season}${number}`),
      tvrage: Number(`${showId}${season}${number}`),
      imdb: `tt${showId}${season}${number}`,
    },
    number,
    season,
    title: `S${season}E${number}`,
    first_aired: firstAired ?? null,
  };
}

describe('shows helper', () => {
  describe('isShowFiltered', () => {
    it('should filter when hidden filter with show category does not match', () => {
      const config = {
        filters: [{ name: Filter.HIDDEN, value: true, category: 'show' }],
      } as unknown as Config;
      const show = { ids: { trakt: 123 } } as Show;

      expect(isShowFiltered(config, show, undefined, [])).toBe(true);
    });

    it('should filter when no new episodes (overview) with hide category matches', () => {
      const config = {
        filters: [{ name: Filter.NO_NEW_EPISODES, value: true, category: 'hide' }],
      } as unknown as Config;
      const show = { ids: { trakt: 123 } } as Show;
      const showProgress = {
        aired: 2,
        completed: 2,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      } as ShowProgressCompact;

      expect(isShowFiltered(config, show, showProgress, [])).toBe(true);
    });

    it('should not filter when new episodes remain (overview) with hide category', () => {
      const config = {
        filters: [{ name: Filter.NO_NEW_EPISODES, value: true, category: 'hide' }],
      } as unknown as Config;
      const show = { ids: { trakt: 123 } } as Show;
      const showProgress = {
        aired: 5,
        completed: 2,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
      } as ShowProgressCompact;

      expect(isShowFiltered(config, show, showProgress, [])).toBe(false);
    });
  });

  describe('sortShows', () => {
    it('should sort shows favorites first', () => {
      const config = {
        sort: { by: Sort.LAST_WATCHED },
        sortOptions: [{ name: SortOptions.FAVORITES_FIRST, value: true }],
      } as unknown as Config;

      const shows = [
        { isFavorite: false, show: { title: 'A' } },
        { isFavorite: true, show: { title: 'B' } },
      ] as unknown as ShowInfo[];

      sortShows(config, shows, {});
      expect(shows[0].show?.title).toBe('B');
    });

    it('should sort by newest episode using overview fallback when no detail is stored', () => {
      const config = {
        sort: { by: Sort.NEWEST_EPISODE },
        sortOptions: [],
      } as unknown as Config;

      const showA = createShowInfo(1, 'A');
      const showB = createShowInfo(2, 'B');
      showA.nextEpisode = createEpisodeFull(1, 1, 1, '2020-01-01T00:00:00.000Z');
      showB.nextEpisode = createEpisodeFull(2, 1, 1, '2021-01-01T00:00:00.000Z');

      const shows = [showA, showB];

      sortShows(config, shows, {});

      expect(shows[0]?.show.title).toBe('B');
    });

    it('should sort by oldest episode first', () => {
      const config = {
        sort: { by: Sort.OLDEST_EPISODE },
        sortOptions: [],
      } as unknown as Config;

      const showA = createShowInfo(1, 'A');
      const showB = createShowInfo(2, 'B');
      showA.nextEpisode = { season: 1, number: 1 } as EpisodeFull;
      showB.nextEpisode = { season: 1, number: 1 } as EpisodeFull;

      const shows = [showA, showB];
      const showsEpisodes: Record<string, EpisodeFull | undefined> = {
        [toEpisodeId(1, 1, 1)]: createEpisodeFull(1, 1, 1, '2020-01-01T00:00:00.000Z'),
        [toEpisodeId(2, 1, 1)]: createEpisodeFull(2, 1, 1, '2021-01-01T00:00:00.000Z'),
      };

      sortShows(config, shows, showsEpisodes);

      expect(shows[0]?.show.title).toBe('A');
    });

    it('should sort by first aired descending', () => {
      const config = {
        sort: { by: Sort.FIRST_AIRED },
        sortOptions: [],
      } as unknown as Config;

      const shows = [
        {
          ...createShowInfo(1, 'A'),
          tmdbShow: { first_air_date: '2019-01-01' },
        },
        {
          ...createShowInfo(2, 'B'),
          tmdbShow: { first_air_date: '2021-01-01' },
        },
      ] as ShowInfo[];

      sortShows(config, shows, {});

      expect(shows[0]?.show.title).toBe('B');
    });
  });

  describe('isNextEpisodeOrLater', () => {
    it('should return false if there is no next episode progress', () => {
      const showProgress = {} as ShowProgress;
      const episode = { season: 1, number: 1 } as Episode;
      expect(isNextEpisodeOrLater(showProgress, episode)).toBe(false);
    });

    it('should return true when episode is later in same season', () => {
      const showProgress = {
        next_episode: { ids: { trakt: 1 }, season: 1, number: 2 },
      } as unknown as ShowProgress;
      const episode = { ids: { trakt: 2 }, season: 1, number: 3 } as Episode;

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
