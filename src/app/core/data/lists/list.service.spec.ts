import { computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { dehydrate, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { firstValueFrom } from 'rxjs';
import { ListService } from './list.service';
import { ListApiService } from './list.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { QUERY_CACHE_BUSTER, QUERY_CACHE_DB_NAME, TIER_2_GC_TIME } from '@constants';
import {
  createIndexedDbPersister,
  QUERY_PERSISTER,
  shouldDehydrateQuery,
} from '@core/query/query-persistence';
import { queryKeys } from '@core/query/query-keys';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@core/http/rate-limit';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import type { Show } from '@type/trakt/show';

describe('ListService', () => {
  let service: ListService;
  let api: ListApiService;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let showTranslationsMap: ReturnType<typeof signal<Record<number, { title?: string }>>>;

  const mockList: List = {
    allow_comments: true,
    comment_count: 0,
    created_at: '2024-01-01T00:00:00.000Z',
    description: null,
    display_numbers: true,
    ids: { slug: 'favorites', trakt: 10 },
    item_count: 1,
    likes: 0,
    name: 'Favorites',
    privacy: 'public',
    sort_by: 'rank',
    sort_how: 'asc',
    type: 'personal',
    updated_at: '2024-01-01T00:00:00.000Z',
    user: {
      ids: { slug: 'me' },
      name: 'Me',
      private: false,
      username: 'me',
      vip: false,
      vip_ep: false,
    },
  };

  const secondList: List = {
    ...mockList,
    ids: { slug: '1', trakt: 22 },
    name: 'Numeric Slug List',
  };

  const mockListItem: ListItem = {
    id: 1,
    listed_at: '2024-01-01T00:00:00.000Z',
    notes: null,
    rank: 1,
    show: mockShow,
    type: 'show',
  };

  const mockWatchlistItem: WatchlistItem = {
    id: 1,
    listed_at: '2024-01-01T00:00:00.000Z',
    notes: null,
    show: mockShow,
    type: 'show',
  };

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    showTranslationsMap = signal<Record<number, { title?: string }>>({});

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: TranslationService,
          useValue: {
            translateShow: vi.fn((show: Show) => {
              const translation = showTranslationsMap()[show.ids.trakt];
              return translation?.title ? { ...show, title: translation.title } : { ...show };
            }),
          },
        },
      ],
    });

    service = TestBed.inject(ListService);
    api = TestBed.inject(ListApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('Tier 1 query options', () => {
    it('configures Tier 1 persistence options for watchlist, lists, and numeric-id list items', () => {
      const watchlistOptions = api.watchlistQueryOptions();
      const listsOptions = api.listsQueryOptions();
      const listItemsOptions = api.listItemsQueryOptions(10);

      expect(watchlistOptions.queryKey).toEqual(queryKeys.watchlist());
      expect(watchlistOptions.staleTime).toBe(Infinity);
      expect(watchlistOptions.gcTime).toBe(Infinity);
      expect(watchlistOptions.refetchOnWindowFocus).toBe(false);
      expect(watchlistOptions.meta).toEqual({ persist: true });

      expect(listsOptions.queryKey).toEqual(queryKeys.lists());
      expect(listsOptions.staleTime).toBe(Infinity);
      expect(listsOptions.gcTime).toBe(Infinity);
      expect(listsOptions.refetchOnWindowFocus).toBe(false);
      expect(listsOptions.meta).toEqual({ persist: true });

      expect(listItemsOptions.queryKey).toEqual(queryKeys.listItems(10));
      expect(listItemsOptions.staleTime).toBe(Infinity);
      expect(listItemsOptions.gcTime).toBe(Infinity);
      expect(listItemsOptions.refetchOnWindowFocus).toBe(false);
      expect(listItemsOptions.meta).toEqual({ persist: true });
      expect(listItemsOptions.enabled).toBe(true);
    });

    it('disables listItems query when numeric list id is missing', () => {
      const options = api.listItemsQueryOptions(undefined);

      expect(options.queryKey).toEqual(queryKeys.listItems(undefined));
      expect(options.enabled).toBe(false);
    });
  });

  describe('syncWatchlist and watchlist reads', () => {
    it('fetches watchlist into QueryClient without writing localStorage and updates reactive signals', async () => {
      const titles = computed(() => service.watchlistItems().map((item) => item.show.title));
      expect(service.hasCachedWatchlist()).toBe(false);
      expect(service.watchlist()).toEqual([]);
      expect(titles()).toEqual([]);

      const syncPromise = service.syncWatchlist();
      await Promise.resolve();
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/watchlist/shows');
      expect(request.request.method).toBe('GET');
      request.flush([mockWatchlistItem]);

      await syncPromise;

      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.watchlist() });
      expect(service.hasCachedWatchlist()).toBe(true);
      expect(service.watchlist()).toEqual([mockWatchlistItem]);
      expect(queryClient.getQueryData(queryKeys.watchlist())).toEqual([mockWatchlistItem]);
      expect(query?.isStale()).toBe(false);
      expect(query?.gcTime).toBe(Infinity);
      expect(titles()).toEqual([mockShow.title]);
      expect(localStorage.getItem('watchlist')).toBeNull();
    });

    it('composes Show translations onto watchlistItems reactively without mutating cached data', () => {
      queryClient.setQueryData(queryKeys.watchlist(), [mockWatchlistItem]);
      showTranslationsMap.set({ [mockShow.ids.trakt]: { title: 'Localized' } });

      const items = service.watchlistItems();

      expect(items).toHaveLength(1);
      expect(items[0].show.title).toBe('Localized');
      expect(service.watchlist()[0].show.title).toBe(mockShow.title);
    });

    it('refetches fresh watchlist from Trakt even when cached data already exists', async () => {
      queryClient.setQueryData(queryKeys.watchlist(), [mockWatchlistItem]);

      const syncPromise = service.syncWatchlist();
      await Promise.resolve();
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/watchlist/shows');
      request.flush([]);

      await syncPromise;

      expect(service.watchlist()).toEqual([]);
      expect(service.hasCachedWatchlist()).toBe(true);
      expect(queryClient.getQueryCache().find({ queryKey: queryKeys.watchlist() })?.isStale()).toBe(
        false,
      );
    });

    it('detects if show is in watchlist', () => {
      queryClient.setQueryData(queryKeys.watchlist(), [mockWatchlistItem]);

      expect(service.isWatchlistItem(mockShow)).toBe(true);
      expect(
        service.isWatchlistItem({
          ...mockShow,
          ids: { ...mockShow.ids, trakt: 333, slug: 'not-in-list' },
        }),
      ).toBe(false);
    });
  });

  describe('syncLists and lists reads', () => {
    it('fetches lists into QueryClient without writing localStorage and evicts orphaned list items', async () => {
      queryClient.setQueryData(queryKeys.listItems(10), [mockListItem]);
      queryClient.setQueryData(queryKeys.listItems(99), [mockListItem]);

      const syncPromise = service.syncLists();
      await Promise.resolve();
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/lists');
      expect(request.request.method).toBe('GET');
      request.flush([mockList]);

      await syncPromise;

      expect(service.hasCachedLists()).toBe(true);
      expect(service.lists()).toEqual([mockList]);
      expect(queryClient.getQueryCache().find({ queryKey: queryKeys.lists() })?.isStale()).toBe(
        false,
      );
      expect(queryClient.getQueryData(queryKeys.listItems(10))).toEqual([mockListItem]);
      expect(queryClient.getQueryData(queryKeys.listItems(99))).toBeUndefined();
      expect(localStorage.getItem('lists')).toBeNull();
    });
  });

  describe('syncListItems and getListItems', () => {
    it('fetches per-list items keyed by numeric Trakt id without writing localStorage', async () => {
      queryClient.setQueryData(queryKeys.lists(), [mockList, secondList]);

      const syncPromise = service.syncListItems(22);
      await Promise.resolve();
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/lists/22/items/show');
      expect(request.request.method).toBe('GET');
      request.flush([mockListItem]);

      await syncPromise;

      expect(queryClient.getQueryData(queryKeys.listItems(22))).toEqual([mockListItem]);
      expect(service.getListItems('1')).toEqual([mockListItem]);
      expect(localStorage.getItem('listItems')).toBeNull();
    });

    it('reuses cached list items when force is not set and refetches when force is true', async () => {
      queryClient.setQueryData(queryKeys.listItems(10), [mockListItem]);

      await service.syncListItems(10);
      expect(queryClient.getQueryData(queryKeys.listItems(10))).toEqual([mockListItem]);
      httpMock.expectNone('https://api.trakt.tv/users/me/lists/10/items/show');

      const forcePromise = service.syncListItems(10, { force: true });
      await Promise.resolve();
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/lists/10/items/show');
      request.flush([]);

      await forcePromise;
      expect(queryClient.getQueryData(queryKeys.listItems(10))).toEqual([]);
      expect(
        queryClient
          .getQueryCache()
          .find({ queryKey: queryKeys.listItems(10) })
          ?.isStale(),
      ).toBe(false);
    });

    it('returns empty array when list slug is missing', () => {
      expect(service.getListItems(undefined)).toEqual([]);
    });

    it('maps existing list items with translations looked up by slug through numeric Trakt id', () => {
      queryClient.setQueryData(queryKeys.lists(), [mockList]);
      queryClient.setQueryData(queryKeys.listItems(10), [mockListItem]);
      showTranslationsMap.set({
        [mockShow.ids.trakt]: { title: 'Translated show' },
      });

      const items = service.getListItems('favorites');

      expect(items).toHaveLength(1);
      expect(items?.[0].show.title).toBe('Translated show');
    });

    it('returns undefined when list items are not cached yet or slug is unknown', () => {
      queryClient.setQueryData(queryKeys.lists(), [mockList]);

      expect(service.getListItems('favorites')).toBeUndefined();
      expect(service.getListItems('unknown')).toBeUndefined();
    });

    it('collects cached custom list show IDs reactively without translating shows', () => {
      const translationService = TestBed.inject(TranslationService);
      expect([...service.listShowIds()]).toEqual([]);

      queryClient.setQueryData(queryKeys.lists(), [mockList]);
      queryClient.setQueryData(queryKeys.listItems(10), [mockListItem]);

      expect([...service.listShowIds()]).toEqual([mockShow.ids.trakt]);
      expect(translationService.translateShow).not.toHaveBeenCalled();
    });
  });

  describe('watchlist optimistic operations and cache clearing', () => {
    it('updates watchlist in QueryClient with Tier 1 persistence defaults and no localStorage writes', () => {
      service.updateWatchlist([mockWatchlistItem]);

      const query = queryClient.getQueryCache().find({ queryKey: queryKeys.watchlist() });
      expect(service.watchlist()).toEqual([mockWatchlistItem]);
      expect(query?.meta).toEqual({ persist: true });
      expect(query?.gcTime).toBe(Infinity);
      expect(localStorage.getItem('watchlist')).toBeNull();
    });

    it('adds a show to watchlist optimistically without mutating previous array or duplicating', () => {
      const initial: WatchlistItem[] = [];
      service.updateWatchlist(initial);

      service.addToWatchlistOptimistically(mockShow);
      service.addToWatchlistOptimistically(mockShow);

      expect(initial).toHaveLength(0);
      expect(service.watchlist()).toHaveLength(1);
      expect(service.watchlist()[0].show.ids.trakt).toBe(mockShow.ids.trakt);
    });

    it('removes an existing show optimistically', () => {
      const otherShow: Show = {
        ...mockShow,
        ids: { ...mockShow.ids, trakt: 999, slug: 'other-show' },
      };
      service.updateWatchlist([
        mockWatchlistItem,
        { ...mockWatchlistItem, id: 2, show: otherShow },
      ]);

      service.removeFromWatchlistOptimistically(mockShow);

      expect(service.watchlist()).toHaveLength(1);
      expect(service.watchlist()[0].show.ids.trakt).toBe(999);
    });

    it('clears watchlist, lists, and all per-list items from QueryClient via clearCache', () => {
      queryClient.setQueryData(queryKeys.watchlist(), [mockWatchlistItem]);
      queryClient.setQueryData(queryKeys.lists(), [mockList]);
      queryClient.setQueryData(queryKeys.listItems(10), [mockListItem]);
      queryClient.setQueryData(queryKeys.listItems(22), [mockListItem]);

      service.clearCache();

      expect(service.hasCachedWatchlist()).toBe(false);
      expect(service.hasCachedLists()).toBe(false);
      expect(service.watchlist()).toEqual([]);
      expect(service.lists()).toEqual([]);
      expect(queryClient.getQueryData(queryKeys.listItems(10))).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.listItems(22))).toBeUndefined();
    });
  });

  describe('Trakt mutation requests', () => {
    it('adds list with default user id', async () => {
      const promise = firstValueFrom(api.addList({ name: 'Favorites' }));
      const request = httpMock.expectOne('https://api.trakt.tv/users/me/lists');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ name: 'Favorites' });
      request.flush(mockList);

      expect(await promise).toEqual(mockList);
    });

    it('removes list for provided user id', async () => {
      const promise = firstValueFrom(
        api.removeList({ ids: { slug: 'watch', trakt: 5 } }, 'tester'),
      );
      const request = httpMock.expectOne('https://api.trakt.tv/users/tester/lists/watch');
      expect(request.request.method).toBe('DELETE');
      request.flush(null);

      await promise;
    });

    it('adds and removes a show from watchlist', async () => {
      const addPromise = firstValueFrom(api.addToWatchlist(mockShow));
      const addRequest = httpMock.expectOne('https://api.trakt.tv/sync/watchlist');
      expect(addRequest.request.method).toBe('POST');
      expect(addRequest.request.body).toEqual({ shows: [{ ids: mockShow.ids }] });
      addRequest.flush({});
      await addPromise;

      const removePromise = firstValueFrom(api.removeFromWatchlist(mockShow));
      const removeRequest = httpMock.expectOne('https://api.trakt.tv/sync/watchlist/remove');
      expect(removeRequest.request.method).toBe('POST');
      expect(removeRequest.request.body).toEqual({ shows: [{ ids: mockShow.ids }] });
      removeRequest.flush({});
      await removePromise;
    });

    it('adds and removes shows by numeric list id', async () => {
      const addPromise = firstValueFrom(api.addShowsToList(11, [1, 2]));
      const addRequest = httpMock.expectOne('https://api.trakt.tv/users/me/lists/11/items');
      expect(addRequest.request.method).toBe('POST');
      expect(addRequest.request.body).toEqual({
        shows: [{ ids: { trakt: 1 } }, { ids: { trakt: 2 } }],
      });
      addRequest.flush({});
      await addPromise;

      const removePromise = firstValueFrom(api.removeShowsFromList(11, [2], 'tester'));
      const removeRequest = httpMock.expectOne(
        'https://api.trakt.tv/users/tester/lists/11/items/remove',
      );
      expect(removeRequest.request.method).toBe('POST');
      expect(removeRequest.request.body).toEqual({
        shows: [{ ids: { trakt: 2 } }],
      });
      removeRequest.flush({});
      await removePromise;
    });
  });

  describe('IndexedDB persistence round-trip', () => {
    let dbName: string;

    function setupPersistedListTest(): {
      persister: ReturnType<typeof createIndexedDbPersister>;
      client: QueryClient;
      persistence: QueryPersistenceService;
      listService: ListService;
      http: HttpTestingController;
    } {
      TestBed.resetTestingModule();
      const persister = createIndexedDbPersister({ dbName });
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: persister },
          provideTanStackQuery(
            () => client,
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          {
            provide: TranslationService,
            useValue: { translateShow: (show: Show): Show => show },
          },
        ],
      });

      return {
        persister,
        client,
        persistence: TestBed.inject(QueryPersistenceService),
        listService: TestBed.inject(ListService),
        http: TestBed.inject(HttpTestingController),
      };
    }

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-list-service-test-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists watchlist, lists, and listItems to IndexedDB and restores them past 14 days with gcTime Infinity', async () => {
      const first = setupPersistedListTest();
      await first.persistence.whenRestored();

      const watchlistPromise = first.listService.syncWatchlist();
      await Promise.resolve();
      first.http
        .expectOne('https://api.trakt.tv/users/me/watchlist/shows')
        .flush([mockWatchlistItem]);
      await watchlistPromise;

      const listsPromise = first.listService.syncLists();
      await Promise.resolve();
      first.http.expectOne('https://api.trakt.tv/users/me/lists').flush([mockList]);
      await listsPromise;

      const listItemsPromise = first.listService.syncListItems(10);
      await Promise.resolve();
      first.http
        .expectOne('https://api.trakt.tv/users/me/lists/10/items/show')
        .flush([mockListItem]);
      await listItemsPromise;
      first.http.verify();

      const dehydrated = dehydrate(first.client, { shouldDehydrateQuery });
      const olderThanTier2 = Date.now() - TIER_2_GC_TIME - 60_000;
      for (const query of dehydrated.queries) {
        query.state.dataUpdatedAt = olderThanTier2;
      }
      await first.persister.persistClient({
        timestamp: olderThanTier2,
        buster: QUERY_CACHE_BUSTER,
        clientState: dehydrated,
      });

      const second = setupPersistedListTest();
      await second.persistence.whenRestored();

      expect(second.listService.watchlist()).toEqual([mockWatchlistItem]);
      expect(second.listService.lists()).toEqual([mockList]);
      expect(second.listService.getListItems('favorites')).toEqual([mockListItem]);
      expect(second.client.getQueryCache().find({ queryKey: queryKeys.watchlist() })?.gcTime).toBe(
        Infinity,
      );
      expect(second.client.getQueryCache().find({ queryKey: queryKeys.lists() })?.gcTime).toBe(
        Infinity,
      );
      expect(
        second.client.getQueryCache().find({ queryKey: queryKeys.listItems(10) })?.gcTime,
      ).toBe(Infinity);
    });
  });
});
