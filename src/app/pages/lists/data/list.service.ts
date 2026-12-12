import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable } from 'rxjs';
import { QueryClient } from '@tanstack/angular-query';
import { TranslationService } from '../../shows/data/translation.service';
import type {
  AddToListResponse,
  AddToWatchlistResponse,
  RemoveFromListResponse,
  RemoveFromWatchlistResponse,
} from '@type/TraktResponse';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import { listItemSchema, listSchema, watchlistItemSchema } from '@type/TraktList';
import type { Show } from '@type/Trakt';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import type { StageSyncOptions } from '@type/Sync';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';

export interface ListQueryOptions<TKey extends readonly unknown[], TData> {
  queryKey: TKey;
  queryFn: () => Promise<TData>;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

export type WatchlistQueryOptions = ListQueryOptions<
  ReturnType<typeof queryKeys.watchlist>,
  WatchlistItem[]
>;

export type ListsQueryOptions = ListQueryOptions<ReturnType<typeof queryKeys.lists>, List[]>;

export type ListItemsQueryOptions = ListQueryOptions<
  ReturnType<typeof queryKeys.listItems>,
  ListItem[]
> & {
  enabled: boolean;
};

const WATCHLIST_KEY_PREFIX = queryKeys.watchlist()[0];
const LISTS_KEY_PREFIX = queryKeys.lists()[0];
const LIST_ITEMS_KEY_PREFIX = queryKeys.listItemsAll()[0];

@Injectable({
  providedIn: 'root',
})
export class ListService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly translationService = inject(TranslationService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly watchlistCacheVersion = signal(0);
  private readonly listsCacheVersion = signal(0);
  private readonly listItemsCacheVersion = signal(0);

  readonly watchlist = computed<WatchlistItem[]>(() => {
    this.watchlistCacheVersion();
    return this.queryClient.getQueryData<WatchlistItem[]>(queryKeys.watchlist()) ?? [];
  });

  readonly lists = computed<List[]>(() => {
    this.listsCacheVersion();
    return this.queryClient.getQueryData<List[]>(queryKeys.lists()) ?? [];
  });

  readonly watchlistItems = computed<WatchlistItem[]>(() =>
    this.watchlist().map((listItem) => ({
      ...listItem,
      show: this.translationService.translateShow(listItem.show),
    })),
  );

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.watchlist(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.lists(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.listItemsAll(), TIER_1_QUERY_DEFAULTS);

    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== 'updated' &&
        event.type !== 'removed' &&
        !(event.type === 'added' && event.query.state.data !== undefined)
      ) {
        return;
      }
      const key = event.query.queryKey[0];
      if (key === WATCHLIST_KEY_PREFIX) {
        this.watchlistCacheVersion.update((version) => version + 1);
      } else if (key === LISTS_KEY_PREFIX) {
        this.listsCacheVersion.update((version) => version + 1);
      } else if (key === LIST_ITEMS_KEY_PREFIX) {
        this.listItemsCacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  watchlistQueryOptions(): WatchlistQueryOptions {
    return {
      queryKey: queryKeys.watchlist(),
      queryFn: (): Promise<WatchlistItem[]> => this.requestWatchlist(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  listsQueryOptions(): ListsQueryOptions {
    return {
      queryKey: queryKeys.lists(),
      queryFn: (): Promise<List[]> => this.requestLists(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  listItemsQueryOptions(listId: number | undefined): ListItemsQueryOptions {
    return {
      queryKey: queryKeys.listItems(listId),
      queryFn: (): Promise<ListItem[]> => this.requestListItems(listId!),
      enabled: listId != null,
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  async syncWatchlist(options?: StageSyncOptions): Promise<void> {
    if (options?.stage) {
      const items = await this.requestWatchlist();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.watchlist(), items);
      });
      return;
    }
    await this.forceFetch(this.watchlistQueryOptions());
  }

  async syncLists(options?: StageSyncOptions): Promise<void> {
    if (options?.stage) {
      const lists = await this.requestLists();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.lists(), lists);
        this.removeOrphanedListItems(lists.map((list) => list.ids.trakt));
      });
      return;
    }
    const lists = await this.forceFetch(this.listsQueryOptions());
    this.removeOrphanedListItems(lists.map((list) => list.ids.trakt));
  }

  async syncListItems(listId: number, options?: { force?: boolean }): Promise<void> {
    const queryOpts = this.listItemsQueryOptions(listId);
    if (options?.force) {
      await this.forceFetch(queryOpts);
      return;
    }
    await this.queryClient.query({ ...queryOpts, staleTime: 'static' });
  }

  private forceFetch<TKey extends readonly unknown[], TData>(
    queryOpts: ListQueryOptions<TKey, TData>,
  ): Promise<TData> {
    void this.queryClient.invalidateQueries({
      queryKey: queryOpts.queryKey,
      exact: true,
      refetchType: 'none',
    });
    return this.queryClient.query(queryOpts);
  }

  hasCachedWatchlist(): boolean {
    return this.queryClient.getQueryData<WatchlistItem[]>(queryKeys.watchlist()) !== undefined;
  }

  hasCachedLists(): boolean {
    return this.queryClient.getQueryData<List[]>(queryKeys.lists()) !== undefined;
  }

  addList(list: Partial<List>, userId = 'me'): Observable<List> {
    return this.http.post<List>(toUrl(API.listAdd, [userId]), list);
  }

  removeList(list: Partial<List>, userId = 'me'): Observable<void> {
    return this.http.delete<void>(toUrl(API.listRemove, [userId, list.ids?.slug]));
  }

  addToWatchlist(show: Show): Observable<AddToWatchlistResponse> {
    return this.http.post<AddToWatchlistResponse>(API.syncWatchlist, {
      shows: [{ ids: show.ids }],
    });
  }

  removeFromWatchlist(show: Show): Observable<RemoveFromWatchlistResponse> {
    return this.http.post<RemoveFromWatchlistResponse>(API.syncWatchlistRemove, {
      shows: [{ ids: show.ids }],
    });
  }

  addShowsToList(listId: number, showIds: number[], userId = 'me'): Observable<AddToListResponse> {
    return this.http.post<AddToListResponse>(toUrl(API.listAddShow, [userId, listId]), {
      shows: showIds.map((showId) => ({
        ids: {
          trakt: showId,
        },
      })),
    });
  }

  removeShowsFromList(
    listId: number,
    showIds: number[],
    userId = 'me',
  ): Observable<RemoveFromListResponse> {
    return this.http.post<RemoveFromListResponse>(toUrl(API.listRemoveShow, [userId, listId]), {
      shows: showIds.map((showId) => ({
        ids: {
          trakt: showId,
        },
      })),
    });
  }

  getListItems(listSlug: string | undefined): ListItem[] | undefined {
    if (!listSlug) return [];
    const list = this.lists().find((list) => list.ids.slug === listSlug);
    this.listItemsCacheVersion();
    if (!list) return undefined;
    const items = this.queryClient.getQueryData<ListItem[]>(queryKeys.listItems(list.ids.trakt));
    return items?.map((listItem) => ({
      ...listItem,
      show: this.translationService.translateShow(listItem.show),
    }));
  }

  updateWatchlist(watchlistItems: WatchlistItem[]): void {
    this.queryClient.setQueryData<WatchlistItem[]>(queryKeys.watchlist(), [...watchlistItems]);
  }

  addToWatchlistOptimistically(show: Show): void {
    const watchlistItems = this.watchlist();
    if (watchlistItems.some((item) => item.show.ids.trakt === show.ids.trakt)) return;

    this.updateWatchlist([
      ...watchlistItems,
      {
        id: show.ids.trakt,
        show,
        listed_at: new Date().toISOString(),
        notes: null,
        type: 'show',
      },
    ]);
  }

  removeFromWatchlistOptimistically(show: Show): void {
    const watchlistItems = this.watchlist();
    const nextWatchlist = watchlistItems.filter(
      (watchlistItem) => watchlistItem.show.ids.trakt !== show.ids.trakt,
    );

    if (nextWatchlist.length !== watchlistItems.length) {
      this.updateWatchlist(nextWatchlist);
    }
  }

  isWatchlistItem(show: Show): boolean {
    return this.watchlist().some(
      (watchlistItem) => watchlistItem.show.ids.trakt === show.ids.trakt,
    );
  }

  removeOrphanedListItems(activeListIds: Iterable<number>): void {
    const activeIds = new Set(activeListIds);
    this.queryClient.removeQueries({
      queryKey: queryKeys.listItemsAll(),
      predicate: (query) => {
        const listId = query.queryKey[1];
        return typeof listId === 'number' && !activeIds.has(listId);
      },
    });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.watchlist() });
    this.queryClient.removeQueries({ queryKey: queryKeys.lists() });
    this.queryClient.removeQueries({ queryKey: queryKeys.listItemsAll() });
  }

  private requestWatchlist(): Promise<WatchlistItem[]> {
    return lastValueFrom(
      this.http
        .get<WatchlistItem[]>(API.watchlist)
        .pipe(parseResponse(watchlistItemSchema.array()), rateLimit()),
    );
  }

  private requestLists(): Promise<List[]> {
    return lastValueFrom(
      this.http.get<List[]>(API.lists).pipe(parseResponse(listSchema.array()), rateLimit()),
    );
  }

  private requestListItems(listId: number): Promise<ListItem[]> {
    return lastValueFrom(
      this.http
        .get<ListItem[]>(toUrl(API.listItems, [listId]))
        .pipe(parseResponse(listItemSchema.array()), rateLimit()),
    );
  }
}
