import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { ShowProgressService } from './show-progress.service';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { ConfigService } from '@core/config/config.service';
import { LanguageShort } from '@type/Config';
import { queryKeys } from '@core/query/query-keys';
import { makeShow } from '@shared/mocks/mockProgress';
import type { EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { TmdbSeason } from '@type/tmdb/episode';

describe('ShowProgressService', () => {
  let service: ShowProgressService;
  let tmdbService: TmdbService;
  let configService: ConfigService;
  let queryClient: QueryClient;

  beforeEach(async () => {
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
      ],
    }).compileComponents();
    service = TestBed.inject(ShowProgressService);
    tmdbService = TestBed.inject(TmdbService);
    configService = TestBed.inject(ConfigService);
  });

  function setProgressOverview(showId: number, progress: Partial<ShowProgressCompact>): void {
    queryClient.setQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
      (current) => ({
        ...current,
        [String(showId)]: progress as ShowProgressCompact,
      }),
    );
  }

  function setProgressDetail(showId: number, progress: Partial<ShowProgress>): void {
    queryClient.setQueryData(queryKeys.showProgress(showId), progress as ShowProgress);
  }

  function setProgress(showId: number, progress: Partial<ShowProgress>): void {
    if ('seasons' in progress && progress.seasons !== undefined) {
      setProgressDetail(showId, progress);
    } else {
      setProgressOverview(showId, progress as Partial<ShowProgressCompact>);
    }
  }

  it.each([
    ['no progress record', undefined, 'unknown'],
    ['missing next episode', {}, 'unknown'],
    ['null next episode', { next_episode: null }, 'none'],
    ['specials next episode', { next_episode: { title: null, season: 0, number: 1 } }, 'none'],
    [
      'synthetic next episode',
      {
        next_episode: {
          ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
          title: null,
          season: 1,
          number: 2,
        },
      },
      'pending',
    ],
    [
      'real next episode',
      { next_episode: { ids: { trakt: 42 }, title: null, season: 1, number: 2 } },
      'episode',
    ],
  ])('maps %s to an explicit Next Episode state', (_label, data, expected) => {
    const show = makeShow(1, 'Alpha');
    if (data !== undefined) setProgress(show.ids.trakt, data as Partial<ShowProgress>);

    expect(service.progress(show)().nextEpisode.state).toBe(expected);
  });

  it('returns zero remaining Episodes for an unaired Show with progress', () => {
    const show = makeShow(2, 'Unaired');
    setProgress(show.ids.trakt, { aired: 0, completed: 0, next_episode: null });

    expect(service.progress(show)()).toMatchObject({ aired: 0, completed: 0, remaining: 0 });
  });

  it('excludes specials from the Show total and keeps their Season summary', () => {
    const show = makeShow(3, 'Specials');
    setProgress(show.ids.trakt, {
      aired: 5,
      completed: 3,
      next_episode: null,
      seasons: [
        { number: 0, aired: 4, completed: 2, title: null, episodes: [] },
        { number: 1, aired: 5, completed: 3, title: null, episodes: [] },
      ],
    });

    const progress = service.progress(show)();
    expect(progress.aired).toBe(5);
    expect(progress.remaining).toBe(2);
    expect(progress.seasons.get(0)).toEqual({ aired: 4, remaining: 2 });
  });

  it('uses overview counts until season details arrive, then reflects seasonal detail', () => {
    const show = makeShow(4, 'Details');
    setProgressOverview(show.ids.trakt, { aired: 10, completed: 3, next_episode: null });
    const progress = service.progress(show);
    expect(progress().remaining).toBe(7);

    setProgressDetail(show.ids.trakt, {
      aired: 10,
      completed: 3,
      next_episode: null,
      seasons: [
        { number: 1, aired: 5, completed: 2, title: null, episodes: [] },
        { number: 2, aired: 7, completed: 1, title: null, episodes: [] },
      ],
    });

    expect(progress().aired).toBe(12);
    expect(progress().remaining).toBe(9);
  });

  it('falls back to fresher overview counts when cached per-Show detail is invalidated by bulk sync', async () => {
    const show = makeShow(11, 'Synced');
    setProgressOverview(show.ids.trakt, { aired: 10, completed: 4, next_episode: null });
    setProgressDetail(show.ids.trakt, {
      aired: 10,
      completed: 4,
      next_episode: null,
      seasons: [{ number: 1, aired: 10, completed: 4, title: null, episodes: [] }],
    });

    const progress = service.progress(show);
    expect(progress().completed).toBe(4);
    expect(progress().remaining).toBe(6);

    setProgressOverview(show.ids.trakt, { aired: 10, completed: 6, next_episode: null });
    await queryClient.invalidateQueries({ queryKey: queryKeys.showProgress(show.ids.trakt) });

    expect(progress().completed).toBe(6);
    expect(progress().remaining).toBe(4);
  });

  it('uses cached TMDB season dates when available and falls back when it is not loaded', () => {
    const show = makeShow(5, 'Airing');
    setProgress(show.ids.trakt, {
      aired: 2,
      completed: 1,
      next_episode: { ids: { trakt: 52 }, title: null, season: 1, number: 4 },
      seasons: [{ number: 1, aired: 2, completed: 1, title: null, episodes: [] }],
    });
    const progress = service.progress(show);
    expect(progress().aired).toBe(2);

    const tmdbSeason: TmdbSeason = {
      id: 1,
      name: 'Season 1',
      poster_path: null,
      episodes: [
        { id: 1, season_number: 1, episode_number: 1, name: 'One', air_date: '2020-01-01' },
        { id: 2, season_number: 1, episode_number: 2, name: 'Two', air_date: '2020-01-02' },
        { id: 3, season_number: 1, episode_number: 3, name: 'Three', air_date: '2020-01-03' },
        { id: 4, season_number: 1, episode_number: 4, name: 'Four', air_date: '2099-01-01' },
      ],
    };
    queryClient.setQueryData(queryKeys.tmdbSeason(show.ids.tmdb!, 1), tmdbSeason);

    expect(progress().aired).toBe(3);
    expect(progress().seasons.get(1)?.aired).toBe(3);
    expect(tmdbService.getCachedTmdbSeason(show.ids.tmdb!, 1)).toEqual(tmdbSeason);
  });

  it('counts an Episode once when it is both cached and stored', () => {
    const show = makeShow(9, 'Overlap');
    setProgress(show.ids.trakt, {
      aired: 2,
      completed: 1,
      next_episode: { ids: { trakt: 92 }, season: 1, number: 2, title: 'Next' },
      seasons: [{ number: 1, aired: 2, completed: 1, title: null, episodes: [] }],
    });
    const episodes: EpisodeFull[] = [1, 2].map((number) => ({
      ids: { trakt: 90 + number, tmdb: 90 + number, tvdb: 90 + number, tvrage: 90 + number },
      season: 1,
      number,
      title: `Episode ${number}`,
      first_aired: '2020-01-01T00:00:00.000Z',
    }));
    service.setSeasonEpisodes(show, 1, episodes);
    queryClient.setQueryData(queryKeys.episode(show.ids.trakt, 1, 2), episodes[1]);

    expect(service.progress(show)()).toMatchObject({ aired: 2, completed: 1, remaining: 1 });
  });

  it('keeps an ended Show without an invented Next Episode when the raw state is unknown', () => {
    const show = makeShow(6, 'Ended');
    setProgress(show.ids.trakt, { aired: 10, completed: 10 });
    queryClient.setQueryData(queryKeys.tmdbShow(show.ids.tmdb!, 'en-US'), {
      status: 'Ended',
    } as never);

    expect(service.progress(show)().nextEpisode).toEqual({ state: 'unknown' });
  });

  it('uses stored episode detail and its translation for the Next Episode state', () => {
    configService.setLanguage(LanguageShort.DE_DE);
    const show = makeShow(7, 'Translated');
    const episode: EpisodeFull = {
      ids: { trakt: 72, tmdb: 72, tvdb: 72, tvrage: 72, imdb: 'tt72' },
      season: 1,
      number: 2,
      title: 'Original title',
      first_aired: '2020-01-01T00:00:00.000Z',
    };
    setProgress(show.ids.trakt, {
      aired: 2,
      completed: 1,
      next_episode: { ids: { trakt: 72 }, season: 1, number: 2, title: 'Overview title' },
    });
    queryClient.setQueryData(queryKeys.episode(show.ids.trakt, 1, 2), episode);
    queryClient.setQueryData(queryKeys.episodeTranslation(show.ids.trakt, 1, 2, 'de-DE'), {
      title: 'Übersetzt',
    });

    expect(service.progress(show)().nextEpisode).toMatchObject({
      state: 'episode',
      episode: { title: 'Übersetzt', first_aired: '2020-01-01T00:00:00.000Z' },
    });
  });

  it('preserves the overview air date and translation when detail is not stored', () => {
    configService.setLanguage(LanguageShort.DE_DE);
    const show = makeShow(8, 'Overview');
    setProgress(show.ids.trakt, {
      aired: 2,
      completed: 1,
      next_episode: {
        ids: { trakt: 82 },
        season: 1,
        number: 2,
        title: 'Overview title',
        first_aired: '2026-06-26T20:00:00.000Z',
      },
    });
    queryClient.setQueryData(queryKeys.episodeTranslation(show.ids.trakt, 1, 2, 'de-DE'), {
      title: 'Übersetzt',
    });

    expect(service.progress(show)().nextEpisode).toMatchObject({
      state: 'episode',
      episode: {
        title: 'Übersetzt',
        first_aired: '2026-06-26T20:00:00.000Z',
      },
    });
  });

  it('ignores cached episode translations when the viewer language is en-US', () => {
    configService.setLanguage(LanguageShort.EN_US);
    const show = makeShow(10, 'English');
    setProgress(show.ids.trakt, {
      aired: 2,
      completed: 1,
      next_episode: {
        ids: { trakt: 102 },
        season: 1,
        number: 2,
        title: 'Original title',
      },
    });
    queryClient.setQueryData(queryKeys.episodeTranslation(show.ids.trakt, 1, 2, 'de-DE'), {
      title: 'Übersetzt',
    });

    expect(service.progress(show)().nextEpisode).toMatchObject({
      state: 'episode',
      episode: { title: 'Original title' },
    });
  });
});
