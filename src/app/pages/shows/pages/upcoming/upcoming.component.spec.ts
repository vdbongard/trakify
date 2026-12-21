import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import UpcomingComponent from './upcoming.component';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { infiniteQueryOptions, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { signal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { addDays, isPast } from 'date-fns';
import { TIER_2_GC_TIME, UPCOMING_DAYS } from '@constants';
import { UpcomingFilter } from '@type/Enum';
import { format, formatForTraktApi } from './upcoming.helpers';
import { mockShow } from '@shared/mocks/mockShow';
import type { EpisodeAiring } from '@type/trakt/show';
import { type Config, FilterCategory } from '@type/Config';
import { EpisodeApiService } from '../../data/episode.api.service';
import { TranslationService } from '../../data/translation.service';
import { TranslationApiService } from '../../data/translation.api.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { queryKeys } from '@shared/query-keys';
import { ConfigService } from '@services/config.service';
import { ListService } from '../../../lists/data/list.service';
import { SyncService } from '@services/sync.service';
import { createMockSyncService, type MockSyncService } from '@shared/mocks/mockSyncService';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY } from 'rxjs';

describe('UpcomingComponent', () => {
  let fixture: ComponentFixture<UpcomingComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => new QueryClient()),
        { provide: SyncService, useValue: createMockSyncService() },
        {
          provide: MatSnackBar,
          useValue: {
            open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY, dismiss: vi.fn() })),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UpcomingComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should show spinner while loading', () => {
    const spinner = fixture.nativeElement.querySelector('t-spinner');
    const shows = fixture.nativeElement.querySelector('t-shows');
    const loadMoreButton = fixture.nativeElement.querySelector('button[matbutton]');
    const errorText = fixture.nativeElement.querySelector('t-error-text');

    expect(spinner).toBeTruthy();
    expect(shows).toBeFalsy();
    expect(loadMoreButton).toBeFalsy();
    expect(errorText).toBeFalsy();
  });

  describe('filters and formatting', () => {
    const createConfig = (filters: Config['upcomingFilters']): Config =>
      ({ upcomingFilters: filters }) as Config;

    it('hides specials based on config filters', () => {
      const component = Object.create(UpcomingComponent.prototype) as UpcomingComponent;

      const specialShowInfo = { nextEpisode: { season: 0 } } as never;
      const regularShowInfo = { nextEpisode: { season: 1 } } as never;

      const hideSpecials = createConfig([
        { category: 'hide', name: UpcomingFilter.SPECIALS, value: true },
      ] as never);
      const showOnlySpecials = createConfig([
        { category: 'show', name: UpcomingFilter.SPECIALS, value: true },
      ] as never);

      expect(component.isSpecial(specialShowInfo, hideSpecials)).toBe(true);
      expect(component.isSpecial(regularShowInfo, hideSpecials)).toBe(false);
      expect(component.isSpecial(regularShowInfo, showOnlySpecials)).toBe(true);
    });

    it('hides watchlist items based on watchlist filter behavior', () => {
      const component = Object.create(UpcomingComponent.prototype) as UpcomingComponent;
      component.listService = {
        isWatchlistItem: vi.fn(() => true),
      } as never;

      const config = createConfig([
        { category: 'hide', name: UpcomingFilter.WATCHLIST_ITEM, value: true },
      ] as never);

      const showInfo = { show: mockShow } as never;

      expect(component.isWatchlistItem(showInfo, config)).toBe(true);
      expect(component.isWatchlistItem({ show: undefined } as never, config)).toBe(true);
    });

    it('formats dates for UI and trakt api', () => {
      const date = new Date('2026-06-15T00:00:00.000Z');

      expect(format(date)).toBe('15-06-2026');
      expect(formatForTraktApi(date)).toBe('2026-06-15');
    });
  });

  describe('show infos join', () => {
    const createAiring = (
      id: number,
      firstAired: string,
      tmdbId: number | null = id,
    ): EpisodeAiring => ({
      first_aired: firstAired,
      show: {
        ...mockShow,
        title: `Show ${id}`,
        ids: {
          ...mockShow.ids,
          trakt: id,
          slug: `show-${id}`,
          tmdb: tmdbId,
          tvdb: id,
          tvrage: id,
          imdb: `tt${id}`,
        },
      },
      episode: {
        ids: {
          trakt: id,
          tmdb: id,
          tvdb: id,
          tvrage: id,
          imdb: `tt${id}`,
        },
        season: 1,
        number: 1,
        title: `Episode ${id}`,
      },
    });

    const pagedCalendar = (
      onCalendar?: (airingId: number) => void,
    ): ((days: number, date: string) => Promise<unknown>) => {
      const airingIdByDate = new Map<string, number>();
      return (_days, date) => {
        if (!airingIdByDate.has(date)) airingIdByDate.set(date, airingIdByDate.size + 1);
        const airingId = airingIdByDate.get(date)!;
        onCalendar?.(airingId);
        return Promise.resolve([
          createAiring(airingId, addDays(new Date(), airingId).toISOString()),
        ]);
      };
    };

    async function setupJoinComponent(
      airings: EpisodeAiring[],
      fetchTmdbShowEntryImplementation: (show: { ids: { tmdb: number } }) => Promise<unknown> = (
        show,
      ) => Promise.resolve({ id: show.ids.tmdb, name: `TMDB ${show.ids.tmdb}` }),
      options?: {
        language?: string;
        upcomingFilters?: Config['upcomingFilters'];
        syncServiceMock?: MockSyncService;
        fetchEpisodeTranslation?: (showIdTrakt: number) => Promise<unknown>;
        fetchCalendarImplementation?: (days: number, date: string) => Promise<unknown>;
      },
    ): Promise<{
      component: UpcomingComponent;
      fixture: ComponentFixture<UpcomingComponent>;
      fetchCalendar: ReturnType<typeof vi.fn>;
      getShowTranslation: ReturnType<typeof vi.fn>;
      fetchEpisodeTranslation: ReturnType<typeof vi.fn>;
      fetchTmdbShowEntry: ReturnType<typeof vi.fn>;
    }> {
      TestBed.resetTestingModule();

      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      const fetchCalendar = vi.fn(
        options?.fetchCalendarImplementation ?? ((): Promise<unknown> => Promise.resolve(airings)),
      );
      const getShowTranslation = vi.fn((show: { title: string }) => ({
        title: `Localized ${show.title}`,
      }));
      const fetchEpisodeTranslation = vi.fn(
        options?.fetchEpisodeTranslation ??
          ((): Promise<unknown> => Promise.resolve({ title: 'Localized episode' })),
      );
      const fetchTmdbShowEntry = vi.fn(fetchTmdbShowEntryImplementation);

      await TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(() => queryClient),
          { provide: ActivatedRoute, useValue: { snapshot: {} } },
          {
            provide: EpisodeApiService,
            useValue: {
              upcomingEpisodesQueryOptions: (): ReturnType<
                typeof infiniteQueryOptions<
                  EpisodeAiring[],
                  Error,
                  { pages: EpisodeAiring[][]; pageParams: number[] },
                  ReturnType<typeof queryKeys.upcomingEpisodes>,
                  number
                >
              > =>
                infiniteQueryOptions({
                  queryKey: queryKeys.upcomingEpisodes(),
                  queryFn: async ({ pageParam }): Promise<EpisodeAiring[]> => {
                    const result = (await fetchCalendar(
                      UPCOMING_DAYS,
                      formatForTraktApi(addDays(new Date(), pageParam * UPCOMING_DAYS)),
                    )) as EpisodeAiring[];
                    return result.filter((airing) => !isPast(airing.first_aired));
                  },
                  initialPageParam: 0,
                  getNextPageParam: (_lastPage, _allPages, lastPageParam): number =>
                    lastPageParam + 1,
                }),
            },
          },
          {
            provide: TranslationService,
            useValue: {
              getShowTranslation,
            },
          },
          {
            provide: TranslationApiService,
            useValue: {
              episodeTranslationQueryOptions: (
                showIdTrakt: number | undefined,
                seasonNumber: number | undefined,
                episodeNumber: number | undefined,
                language: string,
              ): Record<string, unknown> => ({
                queryKey: queryKeys.episodeTranslation(
                  showIdTrakt,
                  seasonNumber,
                  episodeNumber,
                  language,
                ),
                queryFn: (): Promise<unknown> =>
                  fetchEpisodeTranslation(showIdTrakt!).then((res) => res ?? null),
                enabled:
                  showIdTrakt != null &&
                  seasonNumber != null &&
                  episodeNumber != null &&
                  language !== 'en-US',
                staleTime: Infinity,
                gcTime: Infinity,
                refetchOnWindowFocus: false,
                retry: (): boolean => false,
                meta: { persist: true },
              }),
            },
          },
          {
            provide: TmdbApiService,
            useValue: {
              tmdbShowQueryOptions: (
                show: { ids: { tmdb: number } },
                language: string,
              ): Record<string, unknown> => ({
                queryKey: queryKeys.tmdbShow(show?.ids.tmdb ?? null, language),
                queryFn: (): Promise<unknown> => fetchTmdbShowEntry(show),
                enabled: show?.ids.tmdb != null,
                staleTime: Infinity,
                gcTime: TIER_2_GC_TIME,
                refetchOnWindowFocus: false,
                retry: (): boolean => false,
                meta: { persist: true },
              }),
            },
          },
          {
            provide: ConfigService,
            useValue: {
              config: {
                signal: signal({
                  language: options?.language ?? 'de',
                  upcomingFilters: options?.upcomingFilters ?? [],
                }),
              },
            },
          },
          {
            provide: SyncService,
            useValue: options?.syncServiceMock ?? createMockSyncService(),
          },
          {
            provide: ListService,
            useValue: { watchlistItems: signal([]), isWatchlistItem: vi.fn(() => false) },
          },
          { provide: Router, useValue: { url: '/upcoming' } },
          {
            provide: MatSnackBar,
            useValue: {
              open: vi.fn(() => ({ onAction: (): typeof EMPTY => EMPTY, dismiss: vi.fn() })),
            },
          },
        ],
      }).compileComponents();

      const joinFixture = TestBed.createComponent(UpcomingComponent);
      return {
        component: joinFixture.componentInstance,
        fixture: joinFixture,
        fetchCalendar,
        getShowTranslation,
        fetchEpisodeTranslation,
        fetchTmdbShowEntry,
      };
    }

    it('builds a show info with translated show and episode', () => {
      const component = Object.create(UpcomingComponent.prototype) as UpcomingComponent;

      const airing = createAiring(1, '2030-01-01T00:00:00.000Z');
      const info = component.toShowInfo(
        airing,
        { title: 'Localized show' },
        { title: 'Localized episode' },
        { id: 1, name: 'TMDB 1' } as never,
      );

      expect(info.show.title).toBe('Localized show');
      expect(info.nextEpisode?.title).toBe('Localized episode');
      expect(info.nextEpisode?.first_aired).toBe('2030-01-01T00:00:00.000Z');
      expect(info.tmdbShow).toEqual({ id: 1, name: 'TMDB 1' });
    });

    it('joins calendar airings with translations and tmdb artwork', async () => {
      const { component, fetchEpisodeTranslation, fetchTmdbShowEntry } = await setupJoinComponent([
        createAiring(1, addDays(new Date(), 1).toISOString()),
      ]);

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]?.[0]?.show.title).toBe('Localized Show 1');
        expect(component.showInfos()?.[0]?.[0]?.tmdbShow).toEqual({ id: 1, name: 'TMDB 1' });
      });

      const info = component.showInfos()?.[0]?.[0];
      expect(info?.nextEpisode?.title).toBe('Localized episode');
      expect(fetchEpisodeTranslation).toHaveBeenCalledWith(1);
      expect(fetchTmdbShowEntry).toHaveBeenCalledWith(expect.anything());
    });

    it('loads each page’s translations and artwork before requesting the next page', async () => {
      const events: string[] = [];
      const fetchCalendarImplementation = pagedCalendar((airingId) =>
        events.push(`calendar:${airingId}`),
      );

      const fetchEpisodeTranslation = (showIdTrakt: number): Promise<unknown> => {
        events.push(`translation:${showIdTrakt}`);
        return Promise.resolve({ title: `Localized ${showIdTrakt}` });
      };
      const fetchTmdbShowEntryImplementation = (show: {
        ids: { tmdb: number };
      }): Promise<unknown> => {
        events.push(`tmdb:${show.ids.tmdb}`);
        return Promise.resolve({ id: show.ids.tmdb, name: `TMDB ${show.ids.tmdb}` });
      };

      await setupJoinComponent([], fetchTmdbShowEntryImplementation, {
        fetchCalendarImplementation,
        fetchEpisodeTranslation,
      });

      await vi.waitFor(() => {
        expect(events).toContain('tmdb:6');
      });

      for (let id = 1; id <= 6; id++) {
        const calendar = events.indexOf(`calendar:${id}`);
        const translation = events.indexOf(`translation:${id}`);
        const tmdb = events.indexOf(`tmdb:${id}`);

        expect(calendar).toBeGreaterThanOrEqual(0);
        expect(translation).toBeGreaterThan(calendar);
        expect(tmdb).toBeGreaterThan(calendar);

        if (id < 6) {
          const nextCalendar = events.indexOf(`calendar:${id + 1}`);
          expect(translation).toBeLessThan(nextCalendar);
          expect(tmdb).toBeLessThan(nextCalendar);
        }
      }
    });

    it('keeps loading later calendar pages when a page’s artwork fails', async () => {
      const fetchTmdbShowEntryImplementation = (show: {
        ids: { tmdb: number };
      }): Promise<unknown> =>
        show.ids.tmdb === 1
          ? Promise.reject(new Error('tmdb down'))
          : Promise.resolve({ id: show.ids.tmdb, name: `TMDB ${show.ids.tmdb}` });

      const { component } = await setupJoinComponent([], fetchTmdbShowEntryImplementation, {
        fetchCalendarImplementation: pagedCalendar(),
      });

      await vi.waitFor(() => {
        expect(component.upcomingEpisodesQuery.data()?.pages).toHaveLength(6);
      });
    });

    it('filters past airings from calendar pages', async () => {
      const { component } = await setupJoinComponent([
        createAiring(10, addDays(new Date(), 2).toISOString()),
        createAiring(20, addDays(new Date(), -2).toISOString()),
      ]);

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(1);
      });
      expect(component.showInfos()?.[0]?.[0]?.show.title).toBe('Localized Show 10');
    });

    it('keeps airings whose tmdb fetch fails', async () => {
      const { component } = await setupJoinComponent(
        [
          createAiring(10, addDays(new Date(), 2).toISOString()),
          createAiring(20, addDays(new Date(), 3).toISOString()),
        ],
        (show: { ids: { tmdb: number } }) =>
          show.ids.tmdb === 10
            ? Promise.reject(new Error('tmdb down'))
            : Promise.resolve({ id: show.ids.tmdb, name: `TMDB ${show.ids.tmdb}` }),
      );

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(2);
        expect(component.showInfos()?.[0]?.[1]?.tmdbShow).toEqual({
          id: 20,
          name: 'TMDB 20',
        });
      });
      expect(component.showInfos()?.[0]?.[0]?.tmdbShow).toBeNull();
    });

    it('skips the tmdb query for shows without a tmdb id', async () => {
      const { component, fetchTmdbShowEntry } = await setupJoinComponent([
        createAiring(1, addDays(new Date(), 1).toISOString(), null),
      ]);

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(1);
      });

      expect(fetchTmdbShowEntry).not.toHaveBeenCalled();
      expect(component.showInfos()?.[0]?.[0]?.tmdbShow).toBeNull();
      expect(component.showInfos()?.[0]?.[0]?.show.title).toBe('Localized Show 1');
    });

    it('dedupes tmdb queries for multiple episodes of the same show', async () => {
      const first = createAiring(1, addDays(new Date(), 1).toISOString());
      const second: EpisodeAiring = {
        ...createAiring(1, addDays(new Date(), 2).toISOString()),
        episode: { ...createAiring(2, '').episode },
      };
      const { component, fetchTmdbShowEntry } = await setupJoinComponent(
        [first, second],
        (show) =>
          new Promise((resolve) =>
            setTimeout(() => resolve({ id: show.ids.tmdb, name: `TMDB ${show.ids.tmdb}` })),
          ),
      );

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(2);
        expect(component.showInfos()?.[0]?.[0]?.tmdbShow).toEqual({ id: 1, name: 'TMDB 1' });
        expect(component.showInfos()?.[0]?.[1]?.tmdbShow).toEqual({ id: 1, name: 'TMDB 1' });
      });

      expect(component.tmdbShowQueries()).toHaveLength(1);
      expect(fetchTmdbShowEntry).toHaveBeenCalledTimes(1);
    });

    it('keeps airings whose episode translation is missing', async () => {
      const { component } = await setupJoinComponent(
        [createAiring(1, addDays(new Date(), 1).toISOString())],
        undefined,
        { fetchEpisodeTranslation: () => Promise.resolve(null) },
      );

      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(1);
      });

      expect(component.showInfos()?.[0]?.[0]?.nextEpisode?.title).toBe('Episode 1');
      expect(consoleSpy).not.toHaveBeenCalledWith(
        expect.stringContaining('Query data cannot be undefined'),
        expect.anything(),
      );
      consoleSpy.mockRestore();
    });

    it('skips episode translation queries for en-US', async () => {
      const { component, fetchEpisodeTranslation } = await setupJoinComponent(
        [createAiring(1, addDays(new Date(), 1).toISOString())],
        undefined,
        { language: 'en-US' },
      );

      await vi.waitFor(() => {
        expect(component.showInfos()?.[0]).toHaveLength(1);
      });

      expect(component.episodeTranslationQueries()).toHaveLength(0);
      expect(fetchEpisodeTranslation).not.toHaveBeenCalled();
      expect(component.showInfos()?.[0]?.[0]?.nextEpisode?.title).toBe('Episode 1');
    });

    it('lays the fetched pages out as one list and lets only the first load eagerly', async () => {
      const airings = [
        createAiring(1, addDays(new Date(), 1).toISOString()),
        createAiring(2, addDays(new Date(), 2).toISOString()),
      ];
      const { component, fixture: listFixture } = await setupJoinComponent(airings, undefined, {
        language: 'en-US',
      });
      listFixture.detectChanges();

      await vi.waitFor(() => {
        expect(component.pageOffsets()).toEqual([0, 2, 4, 6, 8, 10]);
      });
      listFixture.detectChanges();

      const lists = listFixture.debugElement
        .queryAll(By.directive(ShowsComponent))
        .map((debugElement) => debugElement.componentInstance as ShowsComponent);

      expect(lists.map((list) => list.offset())).toEqual([0, 2, 4, 6, 8, 10]);
      expect(lists.map((list) => list.withEagerImages())).toEqual([
        true,
        false,
        false,
        false,
        false,
        false,
      ]);
    });

    it('does not report empty calendar pages when other pages have episodes', async () => {
      const airing = createAiring(1, addDays(new Date(), 1).toISOString());
      const firstPageDate = formatForTraktApi(new Date());
      const fetchCalendarImplementation = (_days: number, date: string): Promise<unknown> =>
        Promise.resolve(date === firstPageDate ? [airing] : []);

      const { fixture: listFixture } = await setupJoinComponent([], undefined, {
        language: 'en-US',
        fetchCalendarImplementation,
      });

      await vi.waitFor(() => {
        expect(listFixture.componentInstance.upcomingEpisodesQuery.data()?.pages).toHaveLength(6);
      });
      await vi.waitFor(() => {
        listFixture.detectChanges();
        expect(listFixture.nativeElement.querySelectorAll('.empty-state')).toHaveLength(0);
      });
    });

    it('reports an empty calendar once, not once per fetched page', async () => {
      const { fixture: listFixture } = await setupJoinComponent([], undefined, {
        language: 'en-US',
      });

      await vi.waitFor(() => {
        expect(listFixture.componentInstance.upcomingEpisodesQuery.data()?.pages).toHaveLength(6);
      });
      listFixture.detectChanges();

      expect(listFixture.nativeElement.querySelectorAll('.empty-state')).toHaveLength(1);
    });

    it('renders spinner instead of empty state while subsequent initial calendar pages are still fetching', async () => {
      let resolvePage2!: (value: unknown) => void;
      const fetchCalendarImplementation = vi
        .fn()
        .mockResolvedValueOnce([])
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolvePage2 = resolve;
            }),
        )
        .mockResolvedValue([]);

      const { fixture: listFixture } = await setupJoinComponent([], undefined, {
        language: 'en-US',
        fetchCalendarImplementation,
      });

      await vi.waitFor(() => {
        expect(fetchCalendarImplementation).toHaveBeenCalledTimes(2);
      });
      listFixture.detectChanges();

      expect(listFixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
      expect(listFixture.nativeElement.textContent).not.toContain('No shows to display.');

      resolvePage2([]);
      await vi.waitFor(() => {
        expect(listFixture.componentInstance.upcomingEpisodesQuery.data()?.pages).toHaveLength(6);
      });
      listFixture.detectChanges();

      expect(listFixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(listFixture.nativeElement.textContent).toContain('No shows to display.');
    });

    it('renders spinner instead of empty state while watchlist filter is active and watchlist is syncing', async () => {
      const syncServiceMock = createMockSyncService(['watchlist']);
      const { fixture: listFixture } = await setupJoinComponent([], undefined, {
        language: 'en-US',
        syncServiceMock,
        upcomingFilters: [
          { category: FilterCategory.SHOW, name: UpcomingFilter.WATCHLIST_ITEM, value: true },
        ],
      });

      await vi.waitFor(() => {
        expect(listFixture.componentInstance.upcomingEpisodesQuery.data()?.pages).toHaveLength(6);
      });
      listFixture.detectChanges();

      expect(listFixture.nativeElement.querySelector('t-spinner')).toBeTruthy();
      expect(listFixture.nativeElement.textContent).not.toContain('No shows to display.');

      syncServiceMock.pendingTargets.set(new Set());
      listFixture.detectChanges();

      expect(listFixture.nativeElement.querySelector('t-spinner')).toBeNull();
      expect(listFixture.nativeElement.textContent).toContain('No shows to display.');
    });

    it('keeps existing entries visible when a later calendar page fails', async () => {
      const airing = createAiring(1, addDays(new Date(), 1).toISOString());
      const fetchCalendarImplementation = vi
        .fn()
        .mockResolvedValueOnce([airing])
        .mockRejectedValue(new Error('page 2 down'));
      const { component, fixture: errorFixture } = await setupJoinComponent([airing], undefined, {
        language: 'en-US',
        fetchCalendarImplementation,
      });
      const snackBar = TestBed.inject(MatSnackBar);
      errorFixture.detectChanges();

      await vi.waitFor(() => {
        expect(component.airings()).toHaveLength(1);
      });
      await vi.waitFor(() => {
        expect(component.upcomingEpisodesQuery.error()).toBeTruthy();
      });
      errorFixture.detectChanges();
      await errorFixture.whenStable();
      errorFixture.detectChanges();

      expect(errorFixture.nativeElement.querySelector('t-shows')).toBeTruthy();
      await vi.waitFor(() => {
        expect(snackBar.open).toHaveBeenCalledWith('page 2 down', 'Retry', { duration: 8000 });
      });
      expect(errorFixture.nativeElement.querySelector('t-error-text')).toBeNull();
    });
  });
});
