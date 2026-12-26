import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { DialogService } from '@services/dialog.service';
import { mockShow } from '@shared/mocks/mockShow';
import { EpisodeApiService } from '../../data/episode.api.service';
import { EpisodeService } from '../../data/episode.service';
import { ShowApiService } from '../../data/show.api.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TmdbService } from '../../data/tmdb.service';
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
});
