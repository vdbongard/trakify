import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { QueryClient, type UnusedSkipTokenOptions } from '@tanstack/angular-query';
import { TranslationService } from '../../shows/data/translation.service';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import type { Show } from '@type/trakt/show';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@constants';
import type { StageSyncOptions } from '@type/Sync';
import { ListApiService } from './list.api.service';

@Injectable({
  providedIn: 'root',
})
export class ListService {
  private readonly queryClient = inject(QueryClient);
  private readonly translationService = inject(TranslationService);
  private readonly listApi = inject(ListApiService);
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

  readonly listShowIds = computed<ReadonlySet<number>>(() => {
    this.listItemsCacheVersion();
    const ids = new Set<number>();
    for (const list of this.lists()) {
      const items = this.queryClient.getQueryData<ListItem[]>(queryKeys.listItems(list.ids.trakt));
      for (const item of items ?? []) {
        ids.add(item.show.ids.trakt);
      }
    }
    return ids;
  });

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
      if (key === queryKeyPrefixes.watchlist) {
        this.watchlistCacheVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.lists) {
        this.listsCacheVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.listItems) {
        this.listItemsCacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  async syncWatchlist(options?: StageSyncOptions): Promise<void> {
    if (options?.stage) {
      const items = await this.listApi.fetchWatchlist();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.watchlist(), items);
      });
      return;
    }
    await this.forceFetch(this.listApi.watchlistQueryOptions());
  }

  async syncLists(options?: StageSyncOptions): Promise<void> {
    if (options?.stage) {
      const lists = await this.listApi.fetchLists();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.lists(), lists);
        this.removeOrphanedListItems(lists.map((list) => list.ids.trakt));
      });
      return;
    }
    const lists = await this.forceFetch(this.listApi.listsQueryOptions());
    this.removeOrphanedListItems(lists.map((list) => list.ids.trakt));
  }

  async syncListItems(listId: number, options?: { force?: boolean }): Promise<void> {
    const queryOptions = this.listApi.listItemsQueryOptions(listId);
    if (options?.force) {
      await this.forceFetch(queryOptions);
      return;
    }
    await this.queryClient.query({ ...queryOptions, staleTime: 'static' });
  }

  hasCachedWatchlist(): boolean {
    return this.queryClient.getQueryData<WatchlistItem[]>(queryKeys.watchlist()) !== undefined;
  }

  hasCachedLists(): boolean {
    return this.queryClient.getQueryData<List[]>(queryKeys.lists()) !== undefined;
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

  private forceFetch<TData, TKey extends readonly unknown[]>(
    queryOptions: UnusedSkipTokenOptions<TData, Error, TData, TKey>,
  ): Promise<TData> {
    void this.queryClient.invalidateQueries({
      queryKey: queryOptions.queryKey,
      exact: true,
      refetchType: 'none',
    });
    return this.queryClient.query(queryOptions);
  }
}
