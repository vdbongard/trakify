import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { DialogService } from '@shared/dialogs/dialog.service';
import { mockShow } from '@shared/mocks/mockShow';
import { EpisodeApiService } from '@core/data/episodes/episode.api.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import {
  findEpisodeProgress,
  mapTraktPersonSlugs,
  matchingShowInfo,
  orderTmdbShowSeasons,
  resolveNextEpisodeCoordinates,
} from './show.helpers';
import { ShowMetadataService } from './show-metadata.service';
import { ShowNextEpisodeService } from './show-next-episode.service';

describe('show page helpers and reactive facades', () => {
  it('matches showInfo by slug or trakt id', () => {
    const info = { show: mockShow };
    expect(matchingShowInfo(info, mockShow.ids.slug)).toBe(info);
    expect(matchingShowInfo(info, String(mockShow.ids.trakt))).toBe(info);
    expect(matchingShowInfo(info, 'other')).toBeUndefined();
  });

  it('maps cast and crew person tmdb ids to trakt slugs', () => {
    expect(
      mapTraktPersonSlugs({
        cast: [
          { person: { ids: { slug: 'actor-a', tmdb: 10 } } },
          { person: { ids: { slug: 'actor-b', tmdb: null } } },
        ],
        crew: {
          writing: [{ person: { ids: { slug: 'creator-c', tmdb: 11 } } }],
        },
      }),
    ).toEqual({ 10: 'actor-a', 11: 'creator-c' });
  });

  it('reverses seasons when progress exists and moves season 0 to the end', () => {
    const ordered = orderTmdbShowSeasons(
      {
        id: 1,
        name: 'Show',
        seasons: [{ season_number: 0 }, { season_number: 1 }, { season_number: 2 }],
      } as never,
      undefined,
      true,
    );
    expect(ordered.seasons.map((season) => season.season_number)).toEqual([2, 1, 0]);
  });

  it('resolves next episode coordinates for progress, specials, and ended shows', () => {
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: { season: 2, number: 5 } } as never,
        undefined,
        undefined,
      ),
    ).toEqual({ season: 2, episode: 5 });
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: { season: 0, number: 1 } } as never,
        undefined,
        undefined,
      ),
    ).toBeNull();
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: null, aired: 0, completed: 0 } as never,
        { status: 'In Production', number_of_episodes: 10 } as never,
        undefined,
      ),
    ).toEqual({ season: 1, episode: 1 });
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: null, aired: 0, completed: 0 } as never,
        { status: 'In Production', number_of_episodes: 0 } as never,
        undefined,
      ),
    ).toBeNull();
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: null, aired: 0, completed: 0 } as never,
        { status: 'In Production', number_of_episodes: 10 } as never,
        { show: mockShow } as never,
      ),
    ).toBeNull();
    expect(
      resolveNextEpisodeCoordinates(
        { next_episode: null, aired: 0, completed: 0 } as never,
        { status: 'Canceled', number_of_episodes: 10 } as never,
        undefined,
      ),
    ).toBeNull();
    expect(
      resolveNextEpisodeCoordinates({ next_episode: null } as never, undefined, undefined),
    ).toBeNull();
    expect(
      resolveNextEpisodeCoordinates(
        undefined,
        { status: 'Ended' } as never,
        { show: mockShow } as never,
      ),
    ).toBeNull();
    expect(resolveNextEpisodeCoordinates(undefined, undefined, undefined)).toEqual({
      season: 1,
      episode: 1,
    });
  });

  it('finds episode progress inside nested seasons', () => {
    const progress = {
      seasons: [{ number: 2, episodes: [{ number: 3, completed: true, last_watched_at: null }] }],
    } as never;
    expect(findEpisodeProgress(progress, 2, 3)?.completed).toBe(true);
    expect(findEpisodeProgress(progress, 2, 9)).toBeNull();
  });

  it('recomputes ShowMetadataService and ShowNextEpisodeService reactively when read before connect()', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        ShowMetadataService,
        ShowNextEpisodeService,
        {
          provide: DialogService,
          useValue: {
            showTrailer: vi.fn(),
          },
        },
        {
          provide: ShowApiService,
          useValue: {
            showPeopleQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['showPeople', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve({ cast: [] }),
              enabled: false,
            }),
          },
        },
        {
          provide: TmdbService,
          useValue: {
            getCachedTmdbShow: (showId: number | null | undefined): unknown =>
              showId != null
                ? {
                    id: 77,
                    name: 'Cached TMDB Show',
                    poster_path: '/poster.jpg',
                    seasons: [{ season_number: 1 }],
                  }
                : undefined,
            translateTmdbEpisode: (): null => null,
          },
        },
        {
          provide: TmdbApiService,
          useValue: {
            tmdbShowDetailQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['tmdbDetail', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve(undefined),
              enabled: false,
            }),
            tmdbEpisodeQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['tmdbEpisode', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve(undefined),
              enabled: false,
            }),
            tmdbSeasonQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['tmdbSeason', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve(undefined),
              enabled: false,
            }),
          },
        },
        {
          provide: EpisodeApiService,
          useValue: {
            showEpisodesQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['showEpisodes', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve({}),
              enabled: false,
            }),
            episodeQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['episode', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve(undefined),
              enabled: false,
            }),
          },
        },
        {
          provide: EpisodeService,
          useValue: { translateEpisode: (): null => null },
        },
      ],
    });

    const metadata = TestBed.inject(ShowMetadataService);
    const nextEpisodeState = TestBed.inject(ShowNextEpisodeService);

    // Read derived signals BEFORE connect() — must not freeze permanently at undefined.
    expect(metadata.tmdbShow()).toBeUndefined();
    expect(nextEpisodeState.nextEpisode()).toBeUndefined();

    const showData = signal(mockShow);
    const showProgress = signal({
      aired: 2,
      completed: 2,
      last_episode: null,
      next_episode: null,
      reset_at: null,
    });
    metadata.connect({
      showData,
      showProgress,
      showWatched: signal(undefined),
      info: signal(undefined),
      language: signal('en-US'),
    });
    nextEpisodeState.connect({
      showData,
      showProgress,
      showProgressPending: signal(false),
      hasSyncedLibraryCache: signal(false),
      isLoggedIn: signal(true),
      tmdbShow: metadata.tmdbShow,
      showWatched: signal(undefined),
      info: signal(undefined),
      isError: signal(false),
    });

    expect(metadata.tmdbShow()?.name).toBe('Cached TMDB Show');
    expect(metadata.posterPath()).toBe('/poster.jpg');
    expect(nextEpisodeState.nextEpisode()).toEqual([null, null, null]);
  });

  function setupNextEpisodeService(options: {
    fetchEpisode: (showId?: number, season?: number, episode?: number) => Promise<unknown>;
    fetchTmdbEpisode?: (
      tmdbId?: number | null,
      season?: number,
      episode?: number,
    ) => Promise<unknown>;
    translateEpisode?: (
      show: unknown,
      episode: { title?: string | null } | undefined,
    ) => { title?: string | null } | undefined;
  }): ShowNextEpisodeService {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fetchTmdbEpisode =
      options.fetchTmdbEpisode ?? ((): Promise<unknown> => new Promise(() => {}));
    const translateEpisode =
      options.translateEpisode ??
      ((
        _show: unknown,
        episode: { title?: string | null } | undefined,
      ): { title?: string | null } | undefined => episode);

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        ShowNextEpisodeService,
        {
          provide: TmdbService,
          useValue: {
            translateTmdbEpisode: (
              _show: unknown,
              _season: unknown,
              _episode: unknown,
              episode: unknown,
            ): unknown => episode ?? undefined,
          },
        },
        {
          provide: TmdbApiService,
          useValue: {
            tmdbEpisodeQueryOptions: (
              tmdbId?: number | null,
              season?: number,
              episode?: number,
            ): Record<string, unknown> => ({
              queryKey: ['tmdbEpisode', tmdbId, season, episode],
              queryFn: (): Promise<unknown> => fetchTmdbEpisode(tmdbId, season, episode),
              enabled: tmdbId != null && season != null && episode != null,
            }),
            tmdbSeasonQueryOptions: (): Record<string, unknown> => ({
              queryKey: ['tmdbSeason', undefined],
              queryFn: (): Promise<unknown> => Promise.resolve(undefined),
              enabled: false,
            }),
          },
        },
        {
          provide: EpisodeApiService,
          useValue: {
            episodeQueryOptions: (
              showId?: number,
              season?: number,
              episode?: number,
            ): Record<string, unknown> => ({
              queryKey: ['episode', showId, season, episode],
              queryFn: (): Promise<unknown> => options.fetchEpisode(showId, season, episode),
              enabled: showId != null && season != null && episode != null,
            }),
          },
        },
        {
          provide: EpisodeService,
          useValue: { translateEpisode },
        },
      ],
    });

    return TestBed.inject(ShowNextEpisodeService);
  }

  it('exposes the known next episode from showProgress immediately while full details and still load', async () => {
    let resolveEpisode!: (value: unknown) => void;
    let resolveTmdbEpisode!: (value: unknown) => void;
    const episodePromise = new Promise((resolve) => (resolveEpisode = resolve));
    const tmdbEpisodePromise = new Promise((resolve) => (resolveTmdbEpisode = resolve));

    const nextEpisodeState = setupNextEpisodeService({
      fetchEpisode: () => episodePromise,
      fetchTmdbEpisode: () => tmdbEpisodePromise,
      translateEpisode: (_show, episode) =>
        episode ? { ...episode, title: `Translated ${episode.title}` } : undefined,
    });

    nextEpisodeState.connect({
      showData: signal(mockShow),
      showProgress: signal({
        aired: 10,
        completed: 2,
        last_episode: null,
        next_episode: {
          ids: { trakt: 901 },
          season: 1,
          number: 3,
          title: 'Episode 3',
        },
        reset_at: null,
      }),
      showProgressPending: signal(true),
      hasSyncedLibraryCache: signal(true),
      isLoggedIn: signal(true),
      tmdbShow: signal({
        number_of_episodes: 10,
        status: 'Returning Series',
        seasons: [],
      } as never),
      showWatched: signal({ show: mockShow } as never),
      info: signal(undefined),
      isError: signal(false),
    });

    expect(nextEpisodeState.nextEpisodeLoading()).toBe(false);
    expect(nextEpisodeState.nextEpisodeDetailsLoading()).toBe(true);
    expect(nextEpisodeState.nextEpisodeStillLoading()).toBe(true);
    expect(nextEpisodeState.nextTraktEpisode()).toMatchObject({
      ids: { trakt: 901 },
      season: 1,
      number: 3,
      title: 'Translated Episode 3',
    });

    resolveEpisode({
      ids: { trakt: 901 },
      season: 1,
      number: 3,
      title: 'Episode 3',
      first_aired: '2024-05-01T00:00:00.000Z',
      overview: 'Full description.',
    });
    resolveTmdbEpisode({
      id: 901,
      season_number: 1,
      episode_number: 3,
      name: 'Episode 3',
      still_path: '/ep3.jpg',
      air_date: '2024-05-01',
    });

    await vi.waitFor(() => {
      expect(nextEpisodeState.nextEpisodeDetailsLoading()).toBe(false);
      expect(nextEpisodeState.nextEpisodeStillLoading()).toBe(false);
    });
    expect(nextEpisodeState.nextTraktEpisode()).toMatchObject({
      overview: 'Full description.',
      first_aired: '2024-05-01T00:00:00.000Z',
    });
    expect(nextEpisodeState.nextEpisode()?.[1]?.still_path).toBe('/ep3.jpg');
  });

  it('starts loading S01E01 immediately for a known unstarted show when the library overview is synced', async () => {
    const fetchEpisode = vi.fn<
      (showId?: number, season?: number, episode?: number) => Promise<unknown>
    >(() => new Promise(() => {}));
    const nextEpisodeState = setupNextEpisodeService({ fetchEpisode });

    nextEpisodeState.connect({
      showData: signal(mockShow),
      showProgress: signal(undefined),
      showProgressPending: signal(true),
      hasSyncedLibraryCache: signal(true),
      isLoggedIn: signal(true),
      tmdbShow: signal({ number_of_episodes: 8, status: 'Returning Series', seasons: [] } as never),
      showWatched: signal(undefined),
      info: signal(undefined),
      isError: signal(false),
    });

    expect(nextEpisodeState.nextEpisodeLoading()).toBe(false);
    expect(nextEpisodeState.nextEpisodeDetailsLoading()).toBe(true);
    expect(nextEpisodeState.nextEpisodeStillLoading()).toBe(true);
    await vi.waitFor(() => {
      expect(fetchEpisode).toHaveBeenCalledWith(mockShow.ids.trakt, 1, 1);
    });
  });

  it('does not leak the previous show next episode when switching shows on a reused component', async () => {
    const otherShow = {
      ...mockShow,
      ids: { ...mockShow.ids, trakt: 999999, tmdb: 888888, slug: 'other-show' },
      title: 'Other Show',
    };
    const nextEpisodeState = setupNextEpisodeService({
      fetchEpisode: (showId) =>
        showId === mockShow.ids.trakt
          ? Promise.resolve({
              ids: { trakt: 101 },
              season: 1,
              number: 2,
              title: 'Show A Ep 2',
              first_aired: '2024-01-01T00:00:00.000Z',
            })
          : new Promise(() => {}),
      fetchTmdbEpisode: (tmdbId) =>
        tmdbId === mockShow.ids.tmdb
          ? Promise.resolve({
              id: 101,
              season_number: 1,
              episode_number: 2,
              name: 'Show A Ep 2',
              still_path: '/show-a.jpg',
              air_date: '2024-01-01',
            })
          : new Promise(() => {}),
    });

    const showData = signal(mockShow);
    const showProgress = signal({
      aired: 5,
      completed: 1,
      last_episode: null,
      next_episode: { ids: { trakt: 101 }, season: 1, number: 2, title: 'Show A Ep 2' },
      reset_at: null,
    });

    nextEpisodeState.connect({
      showData,
      showProgress,
      showProgressPending: signal(false),
      hasSyncedLibraryCache: signal(true),
      isLoggedIn: signal(true),
      tmdbShow: signal({ number_of_episodes: 5, status: 'Returning Series', seasons: [] } as never),
      showWatched: signal({ show: mockShow } as never),
      info: signal(undefined),
      isError: signal(false),
    });

    await vi.waitFor(() => {
      expect(nextEpisodeState.nextEpisodeDetailsLoading()).toBe(false);
      expect(nextEpisodeState.nextEpisode()?.[1]?.still_path).toBe('/show-a.jpg');
    });

    showData.set(otherShow);
    showProgress.set({
      aired: 10,
      completed: 3,
      last_episode: null,
      next_episode: { ids: { trakt: 202 }, season: 2, number: 1, title: 'Show B Ep 1' },
      reset_at: null,
    });

    expect(nextEpisodeState.nextTraktEpisode()).toMatchObject({
      ids: { trakt: 202 },
      season: 2,
      number: 1,
      title: 'Show B Ep 1',
    });
    expect(nextEpisodeState.nextEpisode()?.[1]).toBeNull();
    expect(nextEpisodeState.nextEpisodeDetailsLoading()).toBe(true);
    expect(nextEpisodeState.nextEpisodeStillLoading()).toBe(true);
  });
});
