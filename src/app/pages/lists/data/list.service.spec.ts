import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { ListService } from './list.service';
import { TranslationService } from '../../shows/data/translation.service';
import { queryKeys } from '@shared/query-keys';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@operator/rateLimit';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import type { Show } from '@type/Trakt';

describe('ListService', () => {
  let service: ListService;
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
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('Tier 1 query options', () => {
    it('disables listItems query when numeric list id is missing', () => {
      const opts = service.listItemsQueryOptions(undefined);

      expect(opts.queryKey).toEqual(queryKeys.listItems(undefined));
      expect(opts.enabled).toBe(false);
    });
  });

  describe('syncWatchlist and watchlist reads', () => {
    it('refetches fresh watchlist from Trakt even when cached data already exists', async () => {
      queryClient.setQueryData(queryKeys.watchlist(), [mockWatchlistItem]);

      const syncPromise = service.syncWatchlist();
      await Promise.resolve();
      const req = httpMock.expectOne('https://api.trakt.tv/users/me/watchlist/shows');
      req.flush([]);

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
      const req = httpMock.expectOne('https://api.trakt.tv/users/me/lists');
      expect(req.request.method).toBe('GET');
      req.flush([mockList]);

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
      const req = httpMock.expectOne('https://api.trakt.tv/users/me/lists/22/items/show');
      expect(req.request.method).toBe('GET');
      req.flush([mockListItem]);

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
      const req = httpMock.expectOne('https://api.trakt.tv/users/me/lists/10/items/show');
      req.flush([]);

      await forcePromise;
      expect(queryClient.getQueryData(queryKeys.listItems(10))).toEqual([]);
      expect(
        queryClient
          .getQueryCache()
          .find({ queryKey: queryKeys.listItems(10) })
          ?.isStale(),
      ).toBe(false);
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
      const promise = firstValueFrom(service.addList({ name: 'Favorites' }));
      const req = httpMock.expectOne('https://api.trakt.tv/users/me/lists');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ name: 'Favorites' });
      req.flush(mockList);

      expect(await promise).toEqual(mockList);
    });

    it('adds and removes shows by numeric list id', async () => {
      const addPromise = firstValueFrom(service.addShowsToList(11, [1, 2]));
      const addReq = httpMock.expectOne('https://api.trakt.tv/users/me/lists/11/items');
      expect(addReq.request.method).toBe('POST');
      expect(addReq.request.body).toEqual({
        shows: [{ ids: { trakt: 1 } }, { ids: { trakt: 2 } }],
      });
      addReq.flush({});
      await addPromise;

      const removePromise = firstValueFrom(service.removeShowsFromList(11, [2], 'tester'));
      const removeReq = httpMock.expectOne(
        'https://api.trakt.tv/users/tester/lists/11/items/remove',
      );
      expect(removeReq.request.method).toBe('POST');
      expect(removeReq.request.body).toEqual({
        shows: [{ ids: { trakt: 2 } }],
      });
      removeReq.flush({});
      await removePromise;
    });
  });
});
