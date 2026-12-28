import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { page } from 'vitest/browser';
import { signal } from '@angular/core';
import ShowComponent from './show.component';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideOAuthClient } from 'angular-oauth2-oidc';
import { EMPTY, of } from 'rxjs';
import { mockShow } from '@shared/mocks/mockShow';
import type { Episode } from '@type/trakt/episode';
import type { ShowInfo } from '@type/Show';
import type { TmdbShow } from '@type/tmdb/show';
import { TmdbService } from '../../data/tmdb.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { ShowService } from '../../data/show.service';
import { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import { ShowApiService } from '../../data/show.api.service';
import { EpisodeService } from '../../data/episode.service';
import { EpisodeApiService } from '../../data/episode.api.service';
import { ShowProgressService } from '../../data/show-progress.service';
import { ListService } from '../../../lists/data/list.service';
import { Title } from '@angular/platform-browser';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '@services/auth.service';
import { DialogService } from '@services/dialog.service';
import { ExecuteService } from '@services/execute.service';
import { TranslationService } from '../../data/translation.service';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { provideTmdbImageLoader } from '@shared/tmdb-image-loader';
import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@constants';
import {
  createEpisodeQueryOptionsStub,
  createShowQueryOptionsStub,
} from '@shared/mocks/mockQueryOptions';

function createTmdbServiceMock(
  tmdbShowSummary: unknown,
  tmdbShowDetail: unknown = { aggregate_credits: { cast: [] } },
): {
  tmdbShowDetailQueryOptions: (
    show: { ids: { tmdb?: number | null } } | undefined,
    language: string,
  ) => Record<string, unknown>;
  getCachedTmdbShow: ReturnType<typeof vi.fn>;
  tmdbSeasonQueryOptions: (tmdbId?: number | null, season?: number) => Record<string, unknown>;
  tmdbEpisodeQueryOptions: (
    tmdbId?: number | null,
    season?: number,
    episode?: number,
  ) => Record<string, unknown>;
  translateTmdbEpisode: (
    _show: unknown,
    _season: unknown,
    _episode: unknown,
    tmdbEpisode: unknown,
  ) => unknown;
  toTmdbSeason: ReturnType<typeof vi.fn>;
} {
  return {
    tmdbShowDetailQueryOptions: (
      show: { ids: { tmdb?: number | null } } | undefined,
      language: string,
    ): Record<string, unknown> => ({
      queryKey: queryKeys.tmdbShowDetail(show?.ids.tmdb ?? null, language),
      queryFn: (): Promise<unknown> => Promise.resolve(tmdbShowDetail),
      enabled: show?.ids.tmdb != null,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: (): boolean => false,
      meta: { persist: true },
    }),
    getCachedTmdbShow: vi.fn((tmdbId?: number | null) =>
      tmdbId != null ? tmdbShowSummary : undefined,
    ),
    tmdbSeasonQueryOptions: (tmdbId?: number | null, season?: number): Record<string, unknown> => ({
      queryKey: queryKeys.tmdbSeason(tmdbId, season),
      queryFn: (): Promise<unknown> => Promise.resolve(null),
      enabled: tmdbId != null && season != null,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: (): boolean => false,
      meta: { persist: true },
    }),
    tmdbEpisodeQueryOptions: (
      tmdbId?: number | null,
      season?: number,
      episode?: number,
    ): Record<string, unknown> => ({
      queryKey: queryKeys.tmdbEpisode(tmdbId, season, episode),
      queryFn: (): Promise<unknown> => Promise.resolve(null),
      enabled: tmdbId != null && season != null && episode != null,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: (): boolean => false,
      meta: { persist: true },
    }),
    translateTmdbEpisode: (
      _show: unknown,
      _season: unknown,
      _episode: unknown,
      tmdbEpisode: unknown,
    ): unknown => tmdbEpisode ?? undefined,
    toTmdbSeason: vi.fn(() => undefined),
  };
}

describe('ShowComponent', () => {
  let component: ShowComponent;
  let fixture: ComponentFixture<ShowComponent>;
  let showsProgressOverviewSignal: ReturnType<typeof signal<Record<string, unknown>>>;
  let showsWatchedSignal: ReturnType<typeof signal<{ show: { ids: { trakt: number } } }[]>>;
  let hasShowsWatchedCacheSignal: ReturnType<typeof signal<boolean>>;
  let hasShowsProgressOverviewCacheSignal: ReturnType<typeof signal<boolean>>;
  let watchlistSignal: ReturnType<typeof signal<{ show: { ids: { trakt: number } } }[]>>;
  let fetchShowProgressMock: ReturnType<typeof vi.fn<(traktId?: number) => Promise<unknown>>>;
  let queryClient: QueryClient;

  function createShowProgressQueryOptionsMock(
    fetchShowProgress: (traktId?: number) => Promise<unknown>,
  ): (traktId?: number) => Record<string, unknown> {
    return (traktId?: number): Record<string, unknown> => ({
      queryKey: queryKeys.showProgress(traktId),
      queryFn: (): Promise<unknown> => fetchShowProgress(traktId),
      enabled: traktId != null,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      meta: { persist: true },
    });
  }

  beforeEach(async () => {
    showsProgressOverviewSignal = signal<Record<string, unknown>>({});
    showsWatchedSignal = signal<{ show: { ids: { trakt: number } } }[]>([]);
    hasShowsWatchedCacheSignal = signal(false);
    hasShowsProgressOverviewCacheSignal = signal(false);
    watchlistSignal = signal<{ show: { ids: { trakt: number } } }[]>([]);
    fetchShowProgressMock = vi.fn<(traktId?: number) => Promise<unknown>>(() =>
      Promise.resolve({
        aired: 0,
        completed: 0,
        last_episode: null,
        last_watched_at: null,
        next_episode: null,
        reset_at: null,
        seasons: [],
      }),
    );

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['show', 'test-show'], mockShow);
    queryClient.setQueryData(queryKeys.tmdbShowDetail(mockShow.ids.tmdb, 'en-US'), {
      id: 10,
      name: 'Test Show',
      status: 'Returning Series',
      seasons: [],
      genres: [],
      created_by: [],
      episode_run_time: [],
      first_air_date: '2022-01-01',
      homepage: '',
      networks: [],
      number_of_episodes: 0,
      overview: '',
      poster_path: null,
      type: '',
      vote_average: 0,
      vote_count: 0,
      aggregate_credits: { cast: [] },
    });

    await TestBed.configureTestingModule({
      providers: [
        provideTmdbImageLoader(),
        provideTanStackQuery(() => queryClient),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({ show: 'test-show' }),
          },
        },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideOAuthClient(),
        {
          provide: ShowService,
          useValue: {
            fetchShow: vi.fn(() => Promise.resolve(mockShow)),
            fetchShowPeople: vi.fn(() => Promise.resolve({ cast: [] })),
            showsWatched: showsWatchedSignal,
            hasShowsWatchedCache: (): boolean => hasShowsWatchedCacheSignal(),
            favorites: { signal: signal<number[]>([]) },
            isFavorite: vi.fn(() => false),
            activeShow: { set: vi.fn() },
            addFavorite: vi.fn(),
            removeFavorite: vi.fn(),
          },
        },
        {
          provide: ShowProgressCacheService,
          useValue: {
            showsProgressOverview: showsProgressOverviewSignal,
            hasShowsProgressOverviewCache: (): boolean => hasShowsProgressOverviewCacheSignal(),
            getShowProgressOverview: (traktId: number): unknown =>
              showsProgressOverviewSignal()[String(traktId)],
          },
        },
        {
          provide: ShowApiService,
          useValue: {
            showQueryOptions: createShowQueryOptionsStub(() => Promise.resolve(mockShow)),
            showProgressQueryOptions: createShowProgressQueryOptionsMock(fetchShowProgressMock),
            showPeopleQueryOptions: (traktId?: number): Record<string, unknown> => ({
              queryKey: queryKeys.showPeople(traktId),
              queryFn: (): Promise<unknown> => Promise.resolve({ cast: [] }),
              enabled: traktId != null,
            }),
          },
        },
        {
          provide: ShowProgressService,
          useValue: {
            progress: vi.fn(() =>
              signal({
                aired: undefined,
                completed: undefined,
                remaining: undefined,
                nextEpisode: { state: 'unknown' },
                seasons: new Map(),
                tmdbSeason: undefined,
              }),
            ),
            setSeasonEpisodes: vi.fn(),
          },
        },
        ...((): { provide: unknown; useValue: unknown }[] => {
          const tmdbMock = createTmdbServiceMock({
            id: 10,
            status: 'Returning Series',
            seasons: [],
            genres: [],
            created_by: [],
            episode_run_time: [],
          });
          return [
            { provide: TmdbService, useValue: tmdbMock },
            { provide: TmdbApiService, useValue: tmdbMock },
          ];
        })(),
        {
          provide: EpisodeService,
          useValue: {
            translateEpisode: (_show: unknown, episode: unknown): unknown => episode ?? undefined,
            fetchEpisode: vi.fn(() => Promise.resolve(null)),
          },
        },
        {
          provide: EpisodeApiService,
          useValue: {
            episodeQueryOptions: createEpisodeQueryOptionsStub(() => Promise.resolve(null)),
            showEpisodesQueryOptions: (
              tmdbShow: unknown,
              show: { ids: { trakt: number } } | undefined,
            ): Record<string, unknown> => ({
              queryKey: queryKeys.episodes(show?.ids.trakt),
              queryFn: (): Promise<Record<string, unknown>> => Promise.resolve({}),
              enabled: !!tmdbShow && !!show,
            }),
          },
        },
        {
          provide: TranslationService,
          useValue: {
            getShowTranslation: vi.fn(() => undefined),
            translateShow: vi.fn((show: unknown) => show),
          },
        },
        {
          provide: ListService,
          useValue: {
            watchlist: watchlistSignal,
            isWatchlistItem: (show: { ids: { trakt: number } }): boolean =>
              watchlistSignal().some((item) => item.show.ids.trakt === show.ids.trakt),
          },
        },
        {
          provide: BreakpointObserver,
          useValue: {
            observe: vi.fn(() => of({ matches: false })),
          },
        },
        { provide: Title, useValue: { setTitle: vi.fn() } },
        provideRouter([]),
        {
          provide: MatSnackBar,
          useValue: {
            open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY })),
          },
        },
        {
          provide: ExecuteService,
          useValue: {
            addEpisode: vi.fn(async () => undefined),
            addShow: vi.fn(),
            addToWatchlist: vi.fn(),
            removeFromWatchlist: vi.fn(),
            removeEpisode: vi.fn(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            isLoggedIn: signal(true),
          },
        },
        {
          provide: DialogService,
          useValue: {
            showTrailer: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ShowComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('show', 'test-show');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should render show page sections', () => {
    const header = fixture.nativeElement.querySelector('t-show-header');
    const cast = fixture.nativeElement.querySelector('t-show-cast');
    const details = fixture.nativeElement.querySelector('t-show-details');
    const nextEpisode = fixture.nativeElement.querySelector('t-show-next-episode');
    const seasons = fixture.nativeElement.querySelector('t-show-seasons');
    const links = fixture.nativeElement.querySelector('t-show-links');

    expect(header).toBeTruthy();
    expect(cast).toBeTruthy();
    expect(details).toBeTruthy();
    expect(nextEpisode).toBeTruthy();
    expect(seasons).toBeTruthy();
    expect(links).toBeTruthy();
  });

  it('links a TMDB cast member to the matching Trakt person slug', async () => {
    const tmdbPersonId = 178979;
    const traktPersonSlug = 'chloe-van-landschoot-7b945d92-1b09-47d3-b5dd-64d194700ca1';
    queryClient.setQueryData(queryKeys.tmdbShowDetail(mockShow.ids.tmdb, 'en-US'), {
      aggregate_credits: {
        cast: [
          {
            adult: false,
            gender: 1,
            id: tmdbPersonId,
            known_for_department: 'Acting',
            name: 'Chloe Van Landschoot',
            original_name: 'Chloe Van Landschoot',
            popularity: 1,
            profile_path: null,
            roles: [{ credit_id: 'credit', character: 'Tabitha Matthews', episode_count: 1 }],
            total_episode_count: 1,
            order: 0,
          },
        ],
      },
    });
    queryClient.setQueryData(['showPeople', mockShow.ids.trakt], {
      cast: [{ person: { ids: { tmdb: tmdbPersonId, slug: traktPersonSlug } } }],
    });
    fixture.detectChanges();

    await vi.waitFor(() => {
      const link = fixture.nativeElement.querySelector('t-show-cast a') as HTMLAnchorElement | null;
      expect(link?.getAttribute('href')).toBe(`/people/${traktPersonSlug}`);
    });
  });

  it('records the seen episode once the add request succeeds', async () => {
    vi.spyOn(TestBed.inject(ExecuteService), 'addEpisode').mockResolvedValue(true);

    await component.addToHistory(
      {
        ids: { trakt: 14 },
        season: 2,
        number: 14,
        title: 'A Memorable Episode',
      },
      mockShow,
    );

    await vi.waitFor(() => {
      expect(component.seenFeedbackEpisodeId()).toBe(14);
    });
  });

  describe('isNewShow', () => {
    it('is undefined while the progress record is still unknown', () => {
      fetchShowProgressMock.mockImplementation(() => new Promise(() => {}));
      fixture.destroy();
      queryClient.removeQueries({ queryKey: queryKeys.showProgress(mockShow.ids.trakt) });
      fixture = TestBed.createComponent(ShowComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('show', 'test-show');
      fixture.detectChanges();

      expect(component.isNewShow()).toBeUndefined();
    });

    it('is true when the fetch finds no progress at all', async () => {
      await vi.waitFor(() => expect(component.isNewShow()).toBe(true));
    });

    it('is true when the fetched progress has no watched episodes (unstarted show)', () => {
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), {
        completed: 0,
        seasons: [],
      });
      fixture.detectChanges();

      expect(component.isNewShow()).toBe(true);
    });

    it('is false once the show has watched episodes', () => {
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), {
        completed: 3,
        seasons: [],
      });
      fixture.detectChanges();

      expect(component.isNewShow()).toBe(false);
    });

    it('keeps the header button for an unstarted watchlist show', () => {
      queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), {
        completed: 0,
        seasons: [],
      });
      watchlistSignal.set([{ show: mockShow }]);
      fixture.detectChanges();

      const header = fixture.debugElement.query(By.css('t-show-header'));
      expect(header).toBeTruthy();
      expect(header.componentInstance.isNewShow()).toBe(true);
      expect(page.getByText('Remove from watchlist')).toBeInTheDocument();
    });

    it('shows the Add to watchlist button immediately for an unstarted show when the library cache is synced', () => {
      hasShowsWatchedCacheSignal.set(true);
      hasShowsProgressOverviewCacheSignal.set(true);
      fetchShowProgressMock.mockImplementation(() => new Promise(() => {}));
      fixture.destroy();
      queryClient.removeQueries({ queryKey: queryKeys.showProgress(mockShow.ids.trakt) });
      fixture = TestBed.createComponent(ShowComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('show', 'test-show');
      fixture.detectChanges();

      expect(component.isNewShow()).toBe(true);
      expect(page.getByText('Add to watchlist')).toBeInTheDocument();
    });

    it('shows Remove from watchlist immediately for a watchlisted show when the library cache is synced', () => {
      hasShowsWatchedCacheSignal.set(true);
      hasShowsProgressOverviewCacheSignal.set(true);
      watchlistSignal.set([{ show: mockShow }]);
      fetchShowProgressMock.mockImplementation(() => new Promise(() => {}));
      fixture.destroy();
      queryClient.removeQueries({ queryKey: queryKeys.showProgress(mockShow.ids.trakt) });
      fixture = TestBed.createComponent(ShowComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('show', 'test-show');
      fixture.detectChanges();

      expect(component.isNewShow()).toBe(true);
      expect(page.getByText('Remove from watchlist')).toBeInTheDocument();
    });

    it('is false and withholds the watchlist button when the show is already in showsWatched', () => {
      hasShowsWatchedCacheSignal.set(true);
      hasShowsProgressOverviewCacheSignal.set(true);
      showsWatchedSignal.set([{ show: mockShow }]);
      fetchShowProgressMock.mockImplementation(() => new Promise(() => {}));
      fixture.destroy();
      queryClient.removeQueries({ queryKey: queryKeys.showProgress(mockShow.ids.trakt) });
      fixture = TestBed.createComponent(ShowComponent);
      component = fixture.componentInstance;
      fixture.componentRef.setInput('show', 'test-show');
      fixture.detectChanges();

      expect(component.isNewShow()).toBe(false);
      expect(page.getByText('Add to watchlist')).not.toBeInTheDocument();
    });
  });

  describe('reactive branches', () => {
    interface ReactiveSetupOptions {
      showProgress: unknown;
      tmdbStatus: string;
      tmdbSeasons: { season_number: number }[];
      tmdbNumberOfEpisodes?: number;
      episodeDetails?: Record<number, unknown>;
      isLoggedIn?: boolean;
      isRefreshing?: boolean;
    }

    async function setupReactiveComponent(options: ReactiveSetupOptions): Promise<{
      fixture: ComponentFixture<ShowComponent>;
      component: ShowComponent;
      queryClient: QueryClient;
      fetchShowProgress: ReturnType<typeof vi.fn>;
      episodeServiceMock: {
        episodeQueryOptions: (
          showId?: number,
          season?: number,
          episode?: number,
        ) => Record<string, unknown>;
        translateEpisode: (_show: unknown, episode: unknown) => unknown;
        fetchEpisode: ReturnType<typeof vi.fn>;
        fetchEpisodesFromShow: ReturnType<typeof vi.fn>;
      };
      tmdbServiceMock: {
        toTmdbSeason: ReturnType<typeof vi.fn>;
      };
      titleMock: {
        setTitle: ReturnType<typeof vi.fn>;
      };
    }> {
      TestBed.resetTestingModule();

      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      queryClient.setQueryData(['show', 'test-show'], mockShow);
      if (options.showProgress !== undefined) {
        queryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), options.showProgress);
      }
      queryClient.setQueryData(queryKeys.tmdbShowDetail(mockShow.ids.tmdb, 'en-US'), {
        aggregate_credits: { cast: [] },
      });

      const fetchShowProgress = vi.fn(() => Promise.resolve(options.showProgress));

      const fetchEpisode = vi.fn((_show: unknown, _season: unknown, episodeNumber: number) =>
        Promise.resolve(options.episodeDetails?.[episodeNumber] ?? null),
      );
      const fetchEpisodesFromShow = vi.fn(() => Promise.resolve({}));
      const episodeServiceMock = {
        episodeQueryOptions: createEpisodeQueryOptionsStub((showId, season, episode) =>
          fetchEpisode(showId, season, episode),
        ),
        showEpisodesQueryOptions: (
          tmdbShow: unknown,
          show: { ids: { trakt: number } } | undefined,
        ): Record<string, unknown> => ({
          queryKey: queryKeys.episodes(show?.ids.trakt),
          queryFn: (): Promise<Record<string, unknown>> => fetchEpisodesFromShow(),
          enabled: !!tmdbShow && !!show,
        }),
        translateEpisode: (_show: unknown, episode: unknown): unknown => episode ?? undefined,
        fetchEpisode,
        fetchEpisodesFromShow,
      };

      const tmdbServiceMock = createTmdbServiceMock({
        id: 10,
        status: options.tmdbStatus,
        seasons: options.tmdbSeasons,
        number_of_episodes: options.tmdbNumberOfEpisodes,
      });

      const titleMock = {
        setTitle: vi.fn(),
      };

      TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(() => queryClient),
          {
            provide: ActivatedRoute,
            useValue: {
              params: of({ show: 'test-show' }),
            },
          },
          {
            provide: ShowService,
            useValue: {
              fetchShow: vi.fn(() => Promise.resolve(mockShow)),
              fetchShowPeople: vi.fn(() => Promise.resolve({ cast: [] })),
              showsWatched: signal([]),
              hasShowsWatchedCache: (): boolean => false,
              favorites: { signal: signal<number[]>([]) },
              isFavorite: vi.fn(() => false),
              activeShow: { set: vi.fn() },
            },
          },
          {
            provide: ShowProgressCacheService,
            useValue: {
              showsProgressOverview: signal({}),
              hasShowsProgressOverviewCache: (): boolean => false,
              getShowProgressOverview: vi.fn(() => undefined),
            },
          },
          {
            provide: ShowApiService,
            useValue: {
              showQueryOptions: createShowQueryOptionsStub(() => Promise.resolve(mockShow)),
              showProgressQueryOptions: createShowProgressQueryOptionsMock(fetchShowProgress),
              showPeopleQueryOptions: (traktId?: number): Record<string, unknown> => ({
                queryKey: queryKeys.showPeople(traktId),
                queryFn: (): Promise<unknown> => Promise.resolve({ cast: [] }),
                enabled: traktId != null,
              }),
            },
          },
          {
            provide: ShowProgressService,
            useValue: {
              progress: vi.fn(() =>
                signal({
                  aired: undefined,
                  completed: undefined,
                  remaining: undefined,
                  nextEpisode: { state: 'unknown' },
                  seasons: new Map(),
                  tmdbSeason: undefined,
                }),
              ),
              setSeasonEpisodes: vi.fn(),
            },
          },
          { provide: TmdbService, useValue: tmdbServiceMock },
          { provide: TmdbApiService, useValue: tmdbServiceMock },
          { provide: EpisodeService, useValue: episodeServiceMock },
          { provide: EpisodeApiService, useValue: episodeServiceMock },
          {
            provide: ListService,
            useValue: {
              watchlist: signal([]),
              isWatchlistItem: (): boolean => false,
            },
          },
          {
            provide: BreakpointObserver,
            useValue: {
              observe: vi.fn(() => of({ matches: false })),
            },
          },
          { provide: Title, useValue: titleMock },
          {
            provide: Router,
            useValue: {
              currentNavigation: vi.fn(() => null),
            },
          },
          {
            provide: MatSnackBar,
            useValue: {
              open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY, dismiss: vi.fn() })),
            },
          },
          {
            provide: ExecuteService,
            useValue: {
              addEpisode: vi.fn(async () => undefined),
            },
          },
          {
            provide: AuthService,
            useValue: {
              isLoggedIn: signal(options.isLoggedIn ?? true),
              isRefreshing: signal(options.isRefreshing ?? false),
            },
          },
          {
            provide: DialogService,
            useValue: {
              showTrailer: vi.fn(),
            },
          },
          provideHttpClient(),
          provideHttpClientTesting(),
          provideOAuthClient(),
        ],
      });

      TestBed.overrideComponent(ShowComponent, {
        set: {
          template: '<div>show test host</div>',
        },
      });

      await TestBed.compileComponents();

      const branchFixture = TestBed.createComponent(ShowComponent);
      const branchComponent = branchFixture.componentInstance;
      branchFixture.componentRef.setInput('show', 'test-show');
      branchFixture.detectChanges();
      await branchFixture.whenStable();
      branchFixture.detectChanges();

      return {
        fixture: branchFixture,
        component: branchComponent,
        queryClient,
        fetchShowProgress,
        episodeServiceMock,
        tmdbServiceMock,
        titleMock,
      };
    }

    it('reorders tmdb seasons and sets page title from show', async () => {
      const { component: branchComponent, titleMock } = await setupReactiveComponent({
        showProgress: {
          next_episode: { season: 1, number: 1 },
          seasons: [],
        },
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 1 }, { season_number: 0 }, { season_number: 2 }],
      });

      expect(titleMock.setTitle).toHaveBeenCalledWith(`${mockShow.title} - Trakify`);
      expect(branchComponent.showQuery.isSuccess()).toBe(true);
      expect(branchComponent.tmdbShow()?.seasons.map((season) => season.season_number)).toEqual([
        2, 1, 0,
      ]);
    });

    it('treats specials next episode as null', async () => {
      const { component: branchComponent } = await setupReactiveComponent({
        showProgress: {
          next_episode: { season: 0, number: 1 },
          seasons: [],
        },
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 0 }, { season_number: 1 }],
      });

      expect(branchComponent.nextTraktEpisode()).toBeNull();
    });

    it('does not wait for a next episode Trakt reports as nonexistent', async () => {
      const { component: branchComponent, episodeServiceMock } = await setupReactiveComponent({
        showProgress: {
          next_episode: null,
          seasons: [],
        },
        tmdbStatus: 'Planned',
        tmdbSeasons: [{ season_number: 1 }],
      });

      expect(branchComponent.nextTraktEpisode()).toBeNull();
      expect(branchComponent.nextEpisodeLoading()).toBe(false);
      expect(episodeServiceMock.fetchEpisode).not.toHaveBeenCalled();
    });

    it('falls back to S01E01 for an unstarted unaired show when TMDB has episodes', async () => {
      const { component: branchComponent, episodeServiceMock } = await setupReactiveComponent({
        showProgress: {
          aired: 0,
          completed: 0,
          next_episode: null,
          seasons: [],
        },
        tmdbStatus: 'In Production',
        tmdbSeasons: [{ season_number: 1 }],
        tmdbNumberOfEpisodes: 10,
        episodeDetails: {
          1: {
            ids: { trakt: 101 },
            season: 1,
            number: 1,
            title: 'Chiba City Blues',
            first_aired: '2027-01-21T00:00:00.000Z',
          },
        },
      });

      expect(episodeServiceMock.fetchEpisode).toHaveBeenCalledWith(mockShow.ids.trakt, 1, 1);
      expect(branchComponent.nextTraktEpisode()).toMatchObject({
        season: 1,
        number: 1,
        title: 'Chiba City Blues',
      });
    });

    it('does not fetch S01E01 while the next episode is transiently undefined', async () => {
      const { component: branchComponent, episodeServiceMock } = await setupReactiveComponent({
        showProgress: {
          next_episode: undefined,
          seasons: [],
        },
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 1 }],
      });

      expect(branchComponent.nextTraktEpisode()).toBeNull();
      expect(episodeServiceMock.fetchEpisode).not.toHaveBeenCalled();
    });

    it('keeps the current next episode mounted while the next one loads after mark as seen', async () => {
      const {
        component: branchComponent,
        queryClient: branchQueryClient,
        fixture,
      } = await setupReactiveComponent({
        showProgress: {
          next_episode: { season: 1, number: 2 },
          seasons: [],
        },
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 1 }],
        episodeDetails: {
          2: { ids: { trakt: 20 }, season: 1, number: 2, title: 'Ep 2', first_aired: null },
          3: { ids: { trakt: 30 }, season: 1, number: 3, title: 'Ep 3', first_aired: null },
        },
      });

      expect(branchComponent.nextTraktEpisode()).toMatchObject({ season: 1, number: 2 });

      branchQueryClient.setQueryData(queryKeys.showProgress(mockShow.ids.trakt), {
        next_episode: { ids: { trakt: 0 }, season: 1, number: 3, title: null },
        seasons: [],
      });
      fixture.detectChanges();

      expect(branchComponent.nextTraktEpisode()).toMatchObject({ season: 1, number: 2 });
      expect(branchComponent.nextEpisodeLoading()).toBe(false);

      await fixture.whenStable();
      fixture.detectChanges();
      await vi.waitFor(() => {
        expect(branchComponent.nextTraktEpisode()).toMatchObject({ season: 1, number: 3 });
      });
    });

    it('loads the first episode when logged out without requesting show progress', async () => {
      const {
        component: branchComponent,
        fetchShowProgress,
        episodeServiceMock,
      } = await setupReactiveComponent({
        showProgress: undefined,
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 1 }],
        isLoggedIn: false,
        episodeDetails: {
          1: { ids: { trakt: 10 }, season: 1, number: 1, title: 'Pilot', first_aired: null },
        },
      });

      expect(fetchShowProgress).not.toHaveBeenCalled();
      expect(episodeServiceMock.fetchEpisode).toHaveBeenCalledWith(mockShow.ids.trakt, 1, 1);
      expect(branchComponent.nextTraktEpisode()).toMatchObject({
        season: 1,
        number: 1,
        title: 'Pilot',
      });
      expect(branchComponent.nextEpisodeLoading()).toBe(false);
      expect(branchComponent.isNewShow()).toBe(true);
    });

    it('waits before loading S01E01 while auth token refresh is in progress', async () => {
      const {
        component: branchComponent,
        fetchShowProgress,
        episodeServiceMock,
      } = await setupReactiveComponent({
        showProgress: undefined,
        tmdbStatus: 'Returning Series',
        tmdbSeasons: [{ season_number: 1 }],
        isLoggedIn: false,
        isRefreshing: true,
        episodeDetails: {
          1: { ids: { trakt: 10 }, season: 1, number: 1, title: 'Pilot', first_aired: null },
        },
      });

      expect(fetchShowProgress).not.toHaveBeenCalled();
      expect(episodeServiceMock.fetchEpisode).not.toHaveBeenCalled();
      expect(branchComponent.nextEpisodeLoading()).toBe(true);
    });
  });

  describe('show query errors', () => {
    const mockTmdbShow: TmdbShow = {
      id: 10,
      name: 'Test Show',
      status: 'Returning Series',
      seasons: [],
      genres: [],
      created_by: [],
      episode_run_time: [],
      first_air_date: '2022-01-01',
      homepage: '',
      networks: [],
      number_of_episodes: 0,
      overview: 'A detailed show description the user is reading.',
      poster_path: null,
      type: 'Scripted',
      vote_average: 0,
      vote_count: 0,
      aggregate_credits: { cast: [] },
    };

    async function setupShowQueryErrorComponent(options: {
      seedShow: boolean;
      seedTmdbSummary?: boolean;
      navigationInfo?: ShowInfo;
      failShow?: boolean;
      failTmdbShow?: boolean;
    }): Promise<{ fixture: ComponentFixture<ShowComponent>; component: ShowComponent }> {
      TestBed.resetTestingModule();

      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      if (options.seedShow) {
        queryClient.setQueryData(['show', 'test-show'], mockShow);
        queryClient.setQueryData(queryKeys.tmdbShowDetail(mockShow.ids.tmdb, 'en-US'), {
          aggregate_credits: { cast: [] },
        });
        void queryClient.invalidateQueries({ queryKey: queryKeys.show('test-show') });
      }

      const failShow = options.failShow ?? true;
      const fetchShow = failShow
        ? vi.fn(() =>
            Promise.reject(
              new HttpErrorResponse({
                status: 0,
                url: 'https://api.trakt.tv/shows/test-show',
              }),
            ),
          )
        : vi.fn(() => Promise.resolve(mockShow));

      const cachedSummary = options.seedShow || options.seedTmdbSummary ? mockTmdbShow : undefined;
      const tmdbServiceMock = createTmdbServiceMock(cachedSummary);
      if (options.failTmdbShow) {
        const baseTmdbShowDetailQueryOptions = tmdbServiceMock.tmdbShowDetailQueryOptions;
        tmdbServiceMock.tmdbShowDetailQueryOptions = (show, language): Record<string, unknown> => ({
          ...baseTmdbShowDetailQueryOptions(show, language),
          queryFn: (): Promise<unknown> =>
            Promise.reject(
              new HttpErrorResponse({
                status: 0,
                url: `https://api.themoviedb.org/3/tv/${show?.ids.tmdb ?? ''}`,
              }),
            ),
        });
      }

      await TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(() => queryClient),
          {
            provide: ActivatedRoute,
            useValue: {
              params: of({ show: 'test-show' }),
            },
          },
          {
            provide: ShowService,
            useValue: {
              fetchShow,
              fetchShowPeople: vi.fn(() => Promise.resolve({ cast: [] })),
              showsWatched: signal([]),
              hasShowsWatchedCache: (): boolean => false,
              favorites: { signal: signal<number[]>([]) },
              isFavorite: vi.fn(() => false),
              activeShow: { set: vi.fn() },
              addFavorite: vi.fn(),
              removeFavorite: vi.fn(),
            },
          },
          {
            provide: ShowProgressCacheService,
            useValue: {
              showsProgressOverview: signal({}),
              hasShowsProgressOverviewCache: (): boolean => false,
              getShowProgressOverview: vi.fn(() => undefined),
            },
          },
          {
            provide: ShowApiService,
            useValue: {
              showQueryOptions: createShowQueryOptionsStub(fetchShow),
              showProgressQueryOptions: createShowProgressQueryOptionsMock(
                vi.fn(() => Promise.resolve({ aired: 0, completed: 0, seasons: [] })),
              ),
              showPeopleQueryOptions: (traktId?: number): Record<string, unknown> => ({
                queryKey: queryKeys.showPeople(traktId),
                queryFn: (): Promise<unknown> => Promise.resolve({ cast: [] }),
                enabled: traktId != null,
              }),
            },
          },
          {
            provide: ShowProgressService,
            useValue: {
              progress: vi.fn(() =>
                signal({
                  aired: undefined,
                  completed: undefined,
                  remaining: undefined,
                  nextEpisode: { state: 'unknown' },
                  seasons: new Map(),
                  tmdbSeason: undefined,
                }),
              ),
              setSeasonEpisodes: vi.fn(),
            },
          },
          {
            provide: TmdbService,
            useValue: tmdbServiceMock,
          },
          {
            provide: TmdbApiService,
            useValue: tmdbServiceMock,
          },
          {
            provide: EpisodeService,
            useValue: {
              translateEpisode: (_show: unknown, episode: unknown): unknown => episode ?? undefined,
              fetchEpisode: vi.fn(() => Promise.resolve(null)),
            },
          },
          {
            provide: EpisodeApiService,
            useValue: {
              episodeQueryOptions: createEpisodeQueryOptionsStub(() => Promise.resolve(null)),
              showEpisodesQueryOptions: (
                tmdbShow: unknown,
                show: { ids: { trakt: number } } | undefined,
              ): Record<string, unknown> => ({
                queryKey: queryKeys.episodes(show?.ids.trakt),
                queryFn: (): Promise<Record<string, unknown>> => Promise.resolve({}),
                enabled: !!tmdbShow && !!show,
              }),
            },
          },
          {
            provide: ListService,
            useValue: {
              watchlist: signal([]),
              isWatchlistItem: (): boolean => false,
            },
          },
          {
            provide: BreakpointObserver,
            useValue: {
              observe: vi.fn(() => of({ matches: false })),
            },
          },
          { provide: Title, useValue: { setTitle: vi.fn() } },
          {
            provide: Router,
            useValue: {
              currentNavigation: vi.fn(() =>
                options.navigationInfo ? { extras: { info: options.navigationInfo } } : null,
              ),
            },
          },
          {
            provide: MatSnackBar,
            useValue: {
              open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY, dismiss: vi.fn() })),
            },
          },
          {
            provide: ExecuteService,
            useValue: {
              addEpisode: vi.fn(async () => undefined),
            },
          },
          {
            provide: AuthService,
            useValue: {
              isLoggedIn: signal(true),
            },
          },
          {
            provide: DialogService,
            useValue: {
              showTrailer: vi.fn(),
            },
          },
          provideHttpClient(),
          provideHttpClientTesting(),
          provideOAuthClient(),
        ],
      }).compileComponents();

      const fixture = TestBed.createComponent(ShowComponent);
      const component = fixture.componentInstance;
      fixture.componentRef.setInput('show', 'test-show');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      return { fixture, component };
    }

    it('replaces the page with the error when the show cannot be loaded at all', async () => {
      const { fixture } = await setupShowQueryErrorComponent({ seedShow: false });

      await vi.waitFor(() => {
        expect(fixture.nativeElement.querySelector('t-error-text')).toBeTruthy();
      });
      expect(fixture.nativeElement.querySelector('t-show-header')).toBeNull();
      expect(fixture.nativeElement.querySelector('.container')).toBeNull();
    });

    it('keeps the already loaded page sections and reports the refresh failure in a Snackbar', async () => {
      const { fixture } = await setupShowQueryErrorComponent({ seedShow: true });
      const snackBar = TestBed.inject(MatSnackBar);

      await vi.waitFor(() => {
        expect(snackBar.open).toHaveBeenCalledWith(
          'Could not reach the server. Check your connection and try again.',
          'Retry',
          { duration: 8000 },
        );
      });
      expect(fixture.nativeElement.querySelector('t-error-text')).toBeNull();
      expect(fixture.nativeElement.querySelector('t-show-header')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('t-show-cast')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('t-show-details')).toBeTruthy();
    });

    async function expectPreservedNavigationShowWithSnackbar(
      fixture: ComponentFixture<ShowComponent>,
    ): Promise<void> {
      const snackBar = TestBed.inject(MatSnackBar);

      await vi.waitFor(() => {
        expect(snackBar.open).toHaveBeenCalledWith(
          'Could not reach the server. Check your connection and try again.',
          'Retry',
          { duration: 8000 },
        );
      });
      expect(fixture.nativeElement.querySelector('t-error-text')).toBeNull();
      expect(fixture.nativeElement.querySelector('t-show-header')).toBeTruthy();
      expect(fixture.nativeElement.textContent).toContain(mockTmdbShow.overview);
      expect(fixture.nativeElement.querySelector('t-show-details')).toBeTruthy();
    }

    it('keeps navigation-state show content and description and shows a Snackbar when the show query fails', async () => {
      const { fixture } = await setupShowQueryErrorComponent({
        seedShow: false,
        navigationInfo: { show: mockShow, tmdbShow: mockTmdbShow },
      });

      await expectPreservedNavigationShowWithSnackbar(fixture);
    });

    it('keeps the navigation-state show description and shows a Snackbar when the TMDB show query fails', async () => {
      const { fixture } = await setupShowQueryErrorComponent({
        seedShow: false,
        navigationInfo: { show: mockShow, tmdbShow: mockTmdbShow },
        failShow: false,
        failTmdbShow: true,
      });

      await expectPreservedNavigationShowWithSnackbar(fixture);
    });

    it('keeps cached TMDB summary content on screen without navigation state when the TMDB extended detail query fails', async () => {
      const { fixture } = await setupShowQueryErrorComponent({
        seedShow: false,
        seedTmdbSummary: true,
        failShow: false,
        failTmdbShow: true,
      });

      await expectPreservedNavigationShowWithSnackbar(fixture);
    });

    it('keeps rendered TMDB summary on screen when the show is removed from TMDB cache while staying on the page', async () => {
      const summarySignal = signal<TmdbShow | undefined>(mockTmdbShow);
      const { fixture, component } = await setupShowQueryErrorComponent({
        seedShow: false,
        seedTmdbSummary: true,
        failShow: false,
        failTmdbShow: false,
      });
      const tmdbService = TestBed.inject(TmdbService) as unknown as {
        getCachedTmdbShow: ReturnType<typeof vi.fn>;
      };
      tmdbService.getCachedTmdbShow.mockImplementation(() => summarySignal());
      fixture.detectChanges();

      expect(component.tmdbShow()?.overview).toBe(mockTmdbShow.overview);

      summarySignal.set(undefined);
      fixture.detectChanges();

      expect(component.tmdbShow()?.overview).toBe(mockTmdbShow.overview);
      expect(fixture.nativeElement.textContent).toContain(mockTmdbShow.overview);
    });

    it('ignores navigation-state show data when the route switches to a different show that fails to load', async () => {
      const { fixture } = await setupShowQueryErrorComponent({
        seedShow: false,
        navigationInfo: { show: mockShow, tmdbShow: mockTmdbShow },
      });

      fixture.componentRef.setInput('show', 'other-show');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      await vi.waitFor(() => {
        expect(fixture.nativeElement.querySelector('t-error-text')).toBeTruthy();
      });
      expect(fixture.nativeElement.querySelector('t-show-header')).toBeNull();
    });
  });

  describe('methods', () => {
    it('calls execute service when adding episode to history', async () => {
      const executeService = TestBed.inject(ExecuteService);
      const addEpisodeSpy = vi.spyOn(executeService, 'addEpisode').mockResolvedValue(true);

      const episode: Episode = {
        ids: {
          trakt: 1,
          tmdb: 1,
          tvdb: 1,
          tvrage: 1,
          imdb: 'tt1',
        },
        season: 1,
        number: 1,
        title: 'Episode 1',
      };

      await component.addToHistory(episode, mockShow);

      expect(addEpisodeSpy).toHaveBeenCalledWith(episode, mockShow);
      expect(component.seenFeedbackEpisodeId()).toBe(1);
    });

    it('handles addToHistory errors and leaves seen feedback unset', async () => {
      const executeService = TestBed.inject(ExecuteService);
      const snackBar = TestBed.inject(MatSnackBar);
      vi.spyOn(executeService, 'addEpisode').mockRejectedValue(new Error('failed to add'));
      const openSpy = vi.spyOn(snackBar, 'open').mockReturnValue({
        onAction: (): typeof EMPTY => EMPTY,
      } as never);

      const episode: Episode = {
        ids: {
          trakt: 1,
          tmdb: 1,
          tvdb: 1,
          tvrage: 1,
          imdb: 'tt1',
        },
        season: 1,
        number: 1,
        title: 'Episode 1',
      };

      await component.addToHistory(episode, mockShow);

      expect(component.seenFeedbackEpisodeId()).toBeUndefined();
      expect(openSpy).toHaveBeenCalled();
    });

    it('clears active show on destroy', () => {
      const showService = TestBed.inject(ShowService);
      const activeShowSet = vi.spyOn(showService.activeShow, 'set');

      component.ngOnDestroy();

      expect(activeShowSet).toHaveBeenCalledWith(undefined);
    });
  });
});
