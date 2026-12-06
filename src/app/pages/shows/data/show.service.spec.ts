import { computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { of } from 'rxjs';
import { ShowService } from './show.service';
import { ListService } from '../../lists/data/list.service';
import { TranslationService } from './translation.service';
import { LocalStorageService } from '@services/local-storage.service';
import { SyncDataService } from '@services/sync-data.service';
import { QUERY_PERSISTER, QueryPersistenceService } from '@services/query-persistence.service';
import { queryKeys } from '@shared/query-keys';
import {
  createIndexedDbPersister,
  QUERY_CACHE_DB_NAME,
  TIER_2_GC_TIME,
} from '@shared/query-persistence';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { LocalStorage } from '@type/Enum';
import type { Show, ShowWatched } from '@type/Trakt';
import { mockShow } from '@shared/mocks/mockShow';
import {
  createMockSyncDataService,
  type SyncDataServiceContract,
} from '@shared/mocks/mockSyncDataService';

describe('ShowService', () => {
  let service: ShowService;
  let localStorageServiceMock: {
    setObject: ReturnType<typeof vi.fn>;
    getObject: ReturnType<typeof vi.fn>;
  };
  let translationServiceMock: {
    translateShow: ReturnType<typeof vi.fn>;
    ensureShowTranslation: ReturnType<typeof vi.fn>;
    ensureShowsTranslations: ReturnType<typeof vi.fn>;
  };
  let showTranslationsMap: ReturnType<typeof signal<Record<number, { title?: string }>>>;
  let listServiceMock: {
    watchlist: {
      s: ReturnType<typeof signal<{ show: Show }[]>>;
    };
  };
  let syncDataServiceMock: SyncDataServiceContract;
  let queryClient: QueryClient;

  let favoritesSignal: ReturnType<typeof signal<number[]>>;
  let showsWatchedSignal: ReturnType<typeof signal<ShowWatched[]>>;
  let showsHiddenSignal: ReturnType<typeof signal<{ show: Show }[]>>;
  let showsProgressSignal: ReturnType<typeof signal<Record<number, unknown>>>;

  beforeEach(() => {
    localStorageServiceMock = {
      setObject: vi.fn(),
      getObject: vi.fn(() => undefined),
    };

    showTranslationsMap = signal<Record<number, { title?: string }>>({});
    translationServiceMock = {
      translateShow: vi.fn((show: Show) => {
        const translation = showTranslationsMap()[show.ids.trakt];
        return translation?.title ? { ...show, title: translation.title } : { ...show };
      }),
      ensureShowTranslation: vi.fn(() => Promise.resolve(undefined)),
      ensureShowsTranslations: vi.fn(() => Promise.resolve()),
    };

    listServiceMock = {
      watchlist: {
        s: signal<{ show: Show }[]>([]),
      },
    };

    syncDataServiceMock = createMockSyncDataService();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    TestBed.configureTestingModule({
      providers: [
        provideTanStackQuery(() => queryClient),
        { provide: HttpClient, useValue: { get: vi.fn(), post: vi.fn() } },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        { provide: ListService, useValue: listServiceMock },
        { provide: TranslationService, useValue: translationServiceMock },
        { provide: LocalStorageService, useValue: localStorageServiceMock },
        { provide: SyncDataService, useValue: syncDataServiceMock },
      ],
    });

    service = TestBed.inject(ShowService);
    favoritesSignal = service.favorites.s;
    showsWatchedSignal = service.showsWatched.s;
    showsHiddenSignal = service.showsHidden.s as unknown as ReturnType<
      typeof signal<{ show: Show }[]>
    >;
    showsProgressSignal = service.showsProgress.s as unknown as ReturnType<
      typeof signal<Record<number, unknown>>
    >;
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('requests the requested page and limit for show search', async () => {
    const httpMock = TestBed.inject(HttpClient) as unknown as {
      get: ReturnType<typeof vi.fn>;
    };
    httpMock.get.mockReturnValue(of([]));

    const shows = await service.fetchSearchForShows('from', 2, 20);

    expect(httpMock.get).toHaveBeenCalledWith(
      expect.stringContaining('/search/show?query=from&page=2&limit=20'),
    );
    expect(shows).toEqual([]);
  });

  it('warms the Show translation before the Show resolves and reuses cached Show without refetching', async () => {
    const httpMock = TestBed.inject(HttpClient) as unknown as {
      get: ReturnType<typeof vi.fn>;
    };
    httpMock.get.mockReturnValue(of(mockShow));

    const show = await service.fetchShow('test-show');
    const cached = await service.fetchShow('test-show');

    expect(show).toEqual(mockShow);
    expect(cached).toEqual(mockShow);
    expect(httpMock.get).toHaveBeenCalledTimes(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledTimes(1);
    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
    expect(queryClient.getQueryData(queryKeys.show('test-show'))).toEqual(mockShow);
  });

  describe('showQueryOptions and persisted Show detail cache', () => {
    it('configures Tier 2 persistence options and disables blank slugs', () => {
      const options = service.showQueryOptions('test-show');

      expect(options.queryKey).toEqual(queryKeys.show('test-show'));
      expect(options.enabled).toBe(true);
      expect(options.staleTime).toBe(Infinity);
      expect(options.gcTime).toBe(TIER_2_GC_TIME);
      expect(options.refetchOnWindowFocus).toBe(false);
      expect(options.meta).toEqual({ persist: true });

      expect(service.showQueryOptions('').enabled).toBe(false);
      expect(service.showQueryOptions('   ').enabled).toBe(false);
      expect(service.showQueryOptions(undefined).enabled).toBe(false);

      queryClient.setDefaultOptions({ queries: { retry: 3 } });
      expect(options.retry(0, new HttpErrorResponse({ status: 404 }) as unknown as Error)).toBe(
        false,
      );
      expect(options.retry(0, new HttpErrorResponse({ status: 500 }) as unknown as Error)).toBe(
        true,
      );
    });

    it('clears cached Show detail entries in clearShowDetailCache', () => {
      queryClient.setQueryData(queryKeys.show('test-show'), mockShow);

      service.clearShowDetailCache();

      expect(queryClient.getQueryData(queryKeys.show('test-show'))).toBeUndefined();
    });

    it('persists Trakt Show detail in IndexedDB and restores it with 14-day gcTime on reboot', async () => {
      const dbName = `${QUERY_CACHE_DB_NAME}-show-service-${crypto.randomUUID()}`;
      try {
        TestBed.resetTestingModule();
        const firstClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const firstPersister = createIndexedDbPersister({ dbName });
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: QUERY_PERSISTER, useValue: firstPersister },
            provideTanStackQuery(
              () => firstClient,
              withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
            ),
          ],
        });

        const firstPersistence = TestBed.inject(QueryPersistenceService);
        await firstPersistence.whenRestored();
        const firstService = TestBed.inject(ShowService);
        const firstHttp = TestBed.inject(HttpTestingController);

        const fetchPromise = firstClient.fetchQuery(firstService.showQueryOptions('test-show'));
        await Promise.resolve();
        firstHttp.expectOne('https://api.trakt.tv/shows/test-show').flush(mockShow);
        expect(await fetchPromise).toEqual(mockShow);
        firstHttp.verify();

        const saved = await firstPersister.restoreClient();
        expect(saved?.clientState.queries.map((query) => query.queryKey)).toEqual([
          queryKeys.show('test-show'),
        ]);

        TestBed.resetTestingModule();
        const secondClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const secondPersister = createIndexedDbPersister({ dbName });
        TestBed.configureTestingModule({
          providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            { provide: QUERY_PERSISTER, useValue: secondPersister },
            provideTanStackQuery(
              () => secondClient,
              withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
            ),
          ],
        });

        const secondPersistence = TestBed.inject(QueryPersistenceService);
        await secondPersistence.whenRestored();
        const restoredQuery = secondClient
          .getQueryCache()
          .find({ queryKey: queryKeys.show('test-show') });

        expect(restoredQuery?.state.data).toEqual(mockShow);
        expect(restoredQuery?.gcTime).toBe(TIER_2_GC_TIME);
        expect(restoredQuery?.state.isInvalidated).toBe(false);
      } finally {
        await deleteIndexedDb(dbName);
      }
    });
  });

  it('warms the translations of a searched page before it resolves', async () => {
    const httpMock = TestBed.inject(HttpClient) as unknown as {
      get: ReturnType<typeof vi.fn>;
    };
    httpMock.get.mockReturnValue(of([{ score: 1, type: 'show', show: mockShow }]));

    await service.fetchSearchForShows('test', 1, 10);

    expect(translationServiceMock.ensureShowsTranslations).toHaveBeenCalledWith([mockShow]);
  });

  it('fetches cast people for a show', async () => {
    const httpMock = TestBed.inject(HttpClient) as unknown as {
      get: ReturnType<typeof vi.fn>;
    };
    httpMock.get.mockReturnValue(
      of({
        cast: [
          {
            person: {
              ids: {
                slug: 'chloe-van-landschoot-7b945d92-1b09-47d3-b5dd-64d194700ca1',
                tmdb: 1234,
              },
            },
          },
        ],
      }),
    );

    const people = await service.fetchShowPeople(mockShow.ids.trakt);

    expect(httpMock.get).toHaveBeenCalledWith(
      expect.stringContaining(`/shows/${mockShow.ids.trakt}/people`),
    );
    expect(people.cast?.[0].person.ids.tmdb).toBe(1234);
    expect(people.cast?.[0].person.ids.slug).toBe(
      'chloe-van-landschoot-7b945d92-1b09-47d3-b5dd-64d194700ca1',
    );
  });

  describe('favorites', () => {
    it('should append favorite when not already present', () => {
      const syncSpy = vi.fn(() => Promise.resolve());
      service.favorites.sync = syncSpy;
      favoritesSignal.set([1, 2]);

      service.addFavorite(mockShow);

      expect(service.favorites.s()).toEqual([1, 2, mockShow.ids.trakt]);
      expect(syncSpy).toHaveBeenCalled();
    });

    it('should remove favorite and sync deferred', () => {
      const syncSpy = vi.fn(() => Promise.resolve());
      service.favorites.sync = syncSpy;
      favoritesSignal.set([mockShow.ids.trakt, 2]);

      service.removeFavorite(mockShow);

      expect(service.favorites.s()).toEqual([2]);
      expect(syncSpy).toHaveBeenCalledWith({ deferPublish: true });
    });

    it('should return favorite and hidden flags', () => {
      favoritesSignal.set([mockShow.ids.trakt]);
      showsHiddenSignal.set([{ show: mockShow }]);

      expect(service.isFavorite(mockShow)).toBe(true);
      expect(service.isHidden(mockShow)).toBe(true);
    });
  });

  describe('watchlist and watched updates', () => {
    it('should combine watched and watchlist shows', () => {
      showsWatchedSignal.set([{ show: mockShow } as ShowWatched]);
      listServiceMock.watchlist.s.set([
        {
          show: {
            ...mockShow,
            ids: { ...mockShow.ids, trakt: 999, slug: 'other-show' },
          },
        },
      ]);

      const shows = service.shows();

      expect(shows).toHaveLength(2);
      expect(shows[0].ids.trakt).toBe(mockShow.ids.trakt);
      expect(shows[1].ids.trakt).toBe(999);
    });

    it('should update watched list and persist', () => {
      const watched = [{ show: mockShow } as ShowWatched];

      service.updateShowsWatched(watched);

      expect(service.showsWatched.s()).toEqual(watched);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_WATCHED,
        watched,
      );
    });

    it('should remove watched show and persist', () => {
      const otherShow: Show = {
        ...mockShow,
        ids: { ...mockShow.ids, trakt: 99, slug: 'x' },
      };
      showsWatchedSignal.set([
        { show: mockShow } as ShowWatched,
        { show: otherShow } as ShowWatched,
      ]);

      service.removeShowWatched(mockShow);

      expect(service.showsWatched.s()).toEqual([{ show: otherShow }]);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(LocalStorage.SHOWS_WATCHED, [
        { show: otherShow },
      ]);
    });

    it('should move watched show to front', () => {
      const show1: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 1, slug: 'one' } };
      const show2: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 2, slug: 'two' } };
      showsWatchedSignal.set([{ show: show1 } as ShowWatched, { show: show2 } as ShowWatched]);

      service.moveShowWatchedToFront(1);

      expect(service.showsWatched.s()?.[0].show.ids.trakt).toBe(2);
    });

    it('should return watched index', () => {
      const show1: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 1, slug: 'one' } };
      const show2: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 2, slug: 'two' } };
      showsWatchedSignal.set([{ show: show1 } as ShowWatched, { show: show2 } as ShowWatched]);

      expect(service.getShowWatchedIndex(show2)).toBe(1);
    });
  });

  describe('shows', () => {
    it('should combine watched and watchlisted shows', () => {
      const watched: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 1, slug: 'one' } };
      const watchlisted: Show = { ...mockShow, ids: { ...mockShow.ids, trakt: 2, slug: 'two' } };
      showsWatchedSignal.set([{ show: watched } as ShowWatched]);
      listServiceMock.watchlist.s.set([{ show: watchlisted }]);

      expect(service.shows().map((show) => show.ids.trakt)).toEqual([1, 2]);
    });

    it('should translate show titles', () => {
      showsWatchedSignal.set([{ show: mockShow } as ShowWatched]);
      showTranslationsMap.set({
        [mockShow.ids.trakt]: { title: 'Localized' },
      });

      expect(service.showsTranslated()[0].title).toBe('Localized');
    });

    it('should translate watched shows without mutating the store', () => {
      showsWatchedSignal.set([{ show: mockShow } as ShowWatched]);
      showTranslationsMap.set({
        [mockShow.ids.trakt]: { title: 'Localized' },
      });

      expect(service.showsWatchedTranslated()[0].show.title).toBe('Localized');
      expect(service.showsWatched.s()?.[0].show.title).toBe(mockShow.title);
    });
  });

  describe('syncShowProgress', () => {
    it('should fetch with persist, republish and return the stored progress', async () => {
      const progress = { aired: 1, completed: 0 };
      showsProgressSignal.set({ [mockShow.ids.trakt]: progress });
      const fetchIds = vi.spyOn(service.showsProgress, 'fetchIds').mockResolvedValue({} as never);

      const result = await service.syncShowProgress(mockShow.ids.trakt);

      expect(fetchIds).toHaveBeenCalledWith([mockShow.ids.trakt], { persist: true });
      expect(result).toEqual(progress);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        service.showsProgress.s(),
      );
    });
  });

  describe('searchForAddedShows', () => {
    it('should return starts-with matches first', () => {
      const alpha: Show = { ...mockShow, title: 'Alpha Beta' };
      const beta: Show = {
        ...mockShow,
        title: 'The Alpha',
        ids: { ...mockShow.ids, trakt: 20, slug: 'the-alpha' },
      };

      showsWatchedSignal.set([{ show: alpha } as ShowWatched, { show: beta } as ShowWatched]);
      listServiceMock.watchlist.s.set([]);
      showTranslationsMap.set({
        [alpha.ids.trakt]: { title: 'Alpha Localized' },
      });

      const result = service.searchForAddedShows('alpha');

      expect(result).toHaveLength(2);
      expect(result[0].title.toLowerCase().startsWith('alpha')).toBe(true);
    });
  });

  describe('progress utilities', () => {
    it('should update shows progress and save by default', () => {
      const progress = { [mockShow.ids.trakt]: { aired: 1, completed: 0 } } as never;

      service.updateShowsProgress(progress);

      expect(service.showsProgress.s()).toEqual(progress);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        progress,
      );
    });

    it('should update shows progress without saving when disabled', () => {
      const progress = { [mockShow.ids.trakt]: { aired: 1, completed: 1 } } as never;

      service.updateShowsProgress(progress, { save: false });

      expect(service.showsProgress.s()).toEqual(progress);
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        progress,
      );
    });

    it('should return show progress for given show', () => {
      showsProgressSignal.set({ [mockShow.ids.trakt]: { aired: 10, completed: 5 } });

      expect(service.getShowProgress(mockShow)).toEqual({ aired: 10, completed: 5 });
    });

    it('should update overview-shaped entries through the unified store', () => {
      const overview = { [mockShow.ids.trakt]: { aired: 10, completed: 5 } } as never;

      service.updateShowsProgress(overview);

      expect(service.showsProgress.s()).toEqual(overview);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        overview,
      );
    });

    it('should serve overview-shaped entries through getShowProgress', () => {
      showsProgressSignal.set({ [mockShow.ids.trakt]: { aired: 10, completed: 5 } });

      expect(service.getShowProgress(mockShow)).toEqual({ aired: 10, completed: 5 });
    });
  });

  describe('unified show progress', () => {
    it('should migrate legacy overview entries into the unified store', () => {
      localStorageServiceMock.getObject.mockImplementation((key: string) => {
        if (key === LocalStorage.SHOWS_PROGRESS_OVERVIEW) {
          return {
            [mockShow.ids.trakt]: { aired: 10, completed: 4, next_episode: null },
          };
        }
        return undefined;
      });
      const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {});

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
          ),
          { provide: HttpClient, useValue: { get: vi.fn(), post: vi.fn() } },
          { provide: MatSnackBar, useValue: { open: vi.fn() } },
          { provide: ListService, useValue: listServiceMock },
          { provide: TranslationService, useValue: translationServiceMock },
          { provide: LocalStorageService, useValue: localStorageServiceMock },
          { provide: SyncDataService, useValue: syncDataServiceMock },
        ],
      });
      const migrated = TestBed.inject(ShowService);

      expect(migrated.getShowProgress(mockShow)).toMatchObject({ aired: 10, completed: 4 });
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.anything(),
      );
      expect(removeSpy).toHaveBeenCalledWith(LocalStorage.SHOWS_PROGRESS_OVERVIEW);
      removeSpy.mockRestore();
    });

    it('should mark an episode seen with a single converged write', () => {
      const next = { ids: { trakt: 2 }, season: 1, number: 2, title: 'Ep 2' };
      showsProgressSignal.set({
        [mockShow.ids.trakt]: {
          aired: 10,
          completed: 5,
          next_episode: next,
          seasons: [{ number: 1, aired: 10, completed: 5, episodes: [{ number: 2 }] }],
        },
      });

      const advanced = service.markEpisodeSeen(mockShow, {
        ids: { trakt: 2 },
        season: 1,
        number: 2,
      } as never);

      expect(advanced).toBe(true);
      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['completed']).toBe(6);
      expect(progress['next_episode']).toMatchObject({ season: 1, number: 3 });
      expect(localStorageServiceMock.setObject).toHaveBeenCalledTimes(1);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.anything(),
      );
    });

    it('should not mark when no progress record exists', () => {
      expect(
        service.markEpisodeSeen(mockShow, { ids: { trakt: 1 }, season: 1, number: 1 } as never),
      ).toBe(false);
      expect(localStorageServiceMock.setObject).not.toHaveBeenCalled();
    });

    it('should unmark an episode with a single converged write', () => {
      const watched = { ids: { trakt: 2 }, season: 1, number: 2, title: 'Ep 2' };
      showsProgressSignal.set({
        [mockShow.ids.trakt]: {
          aired: 10,
          completed: 6,
          next_episode: { ids: { trakt: 0 }, season: 1, number: 3, title: null },
          seasons: [
            {
              number: 1,
              aired: 10,
              completed: 6,
              episodes: [{ number: 2, completed: true, last_watched_at: 'x' }],
            },
          ],
        },
      });

      service.unmarkEpisodeSeen(mockShow, watched as never);

      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['completed']).toBe(5);
      expect(progress['next_episode']).toEqual(watched);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.anything(),
      );
    });

    it('should clear the next episode when a show ends', () => {
      showsProgressSignal.set({
        [mockShow.ids.trakt]: {
          aired: 10,
          completed: 10,
          next_episode: { ids: { trakt: 0 }, season: 1, number: 11, title: null },
        },
      });

      service.clearNextEpisode(mockShow);

      expect(
        (service.getShowProgress(mockShow) as unknown as Record<string, never>)['next_episode'],
      ).toBeNull();
    });

    it('should backfill aired entries from the episode store', () => {
      showsProgressSignal.set({
        [mockShow.ids.trakt]: { aired: 1, completed: 0, next_episode: null },
      });

      service.reconcileAiredEntries({
        [`${mockShow.ids.trakt}-1-2`]: {
          season: 1,
          number: 2,
          first_aired: '2020-01-01T00:00:00.000Z',
        } as never,
      });

      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['seasons']).toHaveLength(1);
      expect(progress['aired']).toBe(1);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.anything(),
      );
    });

    const setupBulkOverviewSync = (): void => {
      showsProgressSignal.set({
        [mockShow.ids.trakt]: {
          aired: 10,
          completed: 5,
          next_episode: { season: 1, number: 2 },
          seasons: [{ number: 1, aired: 10, completed: 5, episodes: [] }],
        },
      });
      const httpMock = TestBed.inject(HttpClient) as unknown as {
        get: ReturnType<typeof vi.fn>;
      };
      httpMock.get.mockImplementation((url: string) =>
        url.includes('page=1&')
          ? of([
              {
                show: mockShow,
                progress: {
                  aired: 10,
                  completed: 6,
                  last_episode: null,
                  last_watched_at: null,
                  next_episode: {
                    ids: { trakt: 300 },
                    season: 1,
                    number: 3,
                    title: 'Ep 3',
                  },
                  reset_at: null,
                },
              },
            ])
          : of([]),
      );
    };

    it('should merge bulk overview sync without dropping seasonal detail', async () => {
      setupBulkOverviewSync();
      const shouldDeferSpy = vi.spyOn(syncDataServiceMock, 'shouldDefer');
      const markStagedSpy = vi.spyOn(syncDataServiceMock, 'markStaged');
      const flushSpy = vi.spyOn(service.showsProgress, 'flush');
      const setSpy = vi.spyOn(service.showsProgress.s, 'set');

      await service.syncShowsProgress();

      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['completed']).toBe(6);
      expect(progress['seasons']).toHaveLength(1);
      expect(shouldDeferSpy).toHaveBeenCalledWith(undefined);
      expect(markStagedSpy).not.toHaveBeenCalled();
      expect(flushSpy).not.toHaveBeenCalled();
      expect(setSpy).toHaveBeenCalledTimes(1);
    });

    it('should stage and flush bulk overview sync when deferPublish is true', async () => {
      setupBulkOverviewSync();
      const shouldDeferSpy = vi.spyOn(syncDataServiceMock, 'shouldDefer');
      const markStagedSpy = vi.spyOn(syncDataServiceMock, 'markStaged');
      const flushSpy = vi.spyOn(service.showsProgress, 'flush');

      await service.syncShowsProgress({ deferPublish: true });

      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['completed']).toBe(6);
      expect(progress['seasons']).toHaveLength(1);
      expect(shouldDeferSpy).toHaveBeenCalledWith({ deferPublish: true });
      expect(markStagedSpy).toHaveBeenCalledWith(service.showsProgress.s);
      expect(flushSpy).toHaveBeenCalledTimes(1);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.objectContaining({
          [mockShow.ids.trakt]: expect.objectContaining({ completed: 6 }),
        }),
      );
    });

    it('should defer reactive publication during an active batch and publish on endBatch', async () => {
      setupBulkOverviewSync();
      const completed = computed(() => service.showsProgress.s()[mockShow.ids.trakt]?.completed);
      expect(completed()).toBe(5);

      const markStagedSpy = vi.spyOn(syncDataServiceMock, 'markStaged');
      const flushSpy = vi.spyOn(service.showsProgress, 'flush');
      const setSpy = vi.spyOn(service.showsProgress.s, 'set');

      syncDataServiceMock.beginBatch();
      await service.syncShowsProgress();

      expect(markStagedSpy).toHaveBeenCalledWith(service.showsProgress.s);
      expect(flushSpy).toHaveBeenCalledTimes(1);
      expect(setSpy).not.toHaveBeenCalled();
      expect(completed()).toBe(5);
      expect(localStorageServiceMock.setObject).toHaveBeenCalledWith(
        LocalStorage.SHOWS_PROGRESS,
        expect.objectContaining({
          [mockShow.ids.trakt]: expect.objectContaining({ completed: 6 }),
        }),
      );

      syncDataServiceMock.endBatch();

      expect(setSpy).toHaveBeenCalledTimes(1);
      expect(completed()).toBe(6);
      const progress = service.getShowProgress(mockShow) as unknown as Record<string, never>;
      expect(progress['seasons']).toHaveLength(1);
    });
  });
});
