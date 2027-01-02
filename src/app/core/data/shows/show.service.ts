import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { TIER_1_QUERY_DEFAULTS } from '@constants';
import { createLocalStorageArraySignal } from '@core/config/local-storage-signal';
import { subscribeQueryPrefixVersions } from '@core/query/query-cache';
import { queryKeyPrefixes, queryKeys } from '@core/query/query-keys';
import { LocalStorage } from '@type/Enum';
import type { StageSyncOptions } from '@type/Sync';
import type { Show, ShowHidden, ShowWatched } from '@type/trakt/show';
import { ListService } from '@core/data/lists/list.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { ShowApiService } from './show.api.service';
import { TranslationService } from '@core/data/translations/translation.service';

@Injectable({
  providedIn: 'root',
})
export class ShowService {
  private readonly queryClient = inject(QueryClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly showApi = inject(ShowApiService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly listService = inject(ListService);
  private readonly translationService = inject(TranslationService);

  activeShow = signal<Show | undefined>(undefined);
  favorites = createLocalStorageArraySignal<number>(LocalStorage.FAVORITES);
  private readonly showsWatchedVersion = signal(0);
  private readonly showsHiddenVersion = signal(0);

  readonly showsWatched = computed<ShowWatched[]>(() => {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) ?? [];
  });

  readonly showsHidden = computed<ShowHidden[]>(() => {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) ?? [];
  });

  showsWatchedTranslated = computed(() =>
    this.showsWatched().map((showWatched) => ({
      ...showWatched,
      show: this.translationService.translateShow(showWatched.show),
    })),
  );

  shows = computed(() => [
    ...this.showsWatched().map((showWatched) => showWatched.show),
    ...this.listService.watchlist().map((watchlistItem) => watchlistItem.show),
  ]);

  readonly libraryShowIds = computed<ReadonlySet<number>>(() => {
    const ids = new Set<number>();
    for (const show of this.shows()) {
      ids.add(show.ids.trakt);
    }
    for (const showId of this.listService.listShowIds()) {
      ids.add(showId);
    }
    return ids;
  });

  showsTranslated = computed(() =>
    this.shows().map((show) => this.translationService.translateShow(show)),
  );

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.showsWatched(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showsHidden(), TIER_1_QUERY_DEFAULTS);

    subscribeQueryPrefixVersions(this.queryClient, this.destroyRef, {
      [queryKeyPrefixes.showsWatched]: () =>
        this.showsWatchedVersion.update((version) => version + 1),
      [queryKeyPrefixes.showsHidden]: () =>
        this.showsHiddenVersion.update((version) => version + 1),
    });
  }

  hasShowsWatchedCache(): boolean {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) !== undefined;
  }

  hasShowsHiddenCache(): boolean {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) !== undefined;
  }

  async syncShowsWatched(options?: StageSyncOptions): Promise<ShowWatched[]> {
    if (options?.stage) {
      const showsWatched = await this.showApi.fetchShowsWatched();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsWatched(), showsWatched);
      });
      return showsWatched;
    }

    return this.queryClient.query({
      ...this.showApi.showsWatchedQueryOptions(),
      staleTime: 0,
    });
  }

  async syncShowsHidden(options?: StageSyncOptions): Promise<ShowHidden[]> {
    if (options?.stage) {
      const showsHidden = await this.showApi.fetchShowsHidden();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsHidden(), showsHidden);
      });
      return showsHidden;
    }

    return this.queryClient.query({
      ...this.showApi.showsHiddenQueryOptions(),
      staleTime: 0,
    });
  }

  fetchShow(showId: number | string): Promise<Show> {
    return this.queryClient.query({
      ...this.showApi.showQueryOptions(String(showId)),
      staleTime: 'static',
    });
  }

  clearShowDetailCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.shows() });
  }

  isFavorite(show: Show): boolean {
    return this.favorites.signal().includes(show.ids.trakt);
  }

  isHidden(show: Show): boolean {
    return this.showsHidden().some((showHidden) => showHidden.show.ids.trakt === show.ids.trakt);
  }

  addFavorite(show: Show): void {
    const favorites = this.favorites.signal();
    if (favorites.includes(show.ids.trakt)) return;
    this.favorites.signal.set([...favorites, show.ids.trakt]);
    this.favorites.sync();
  }

  removeFavorite(show: Show): void {
    const favorites = this.favorites.signal();
    if (!favorites.includes(show.ids.trakt)) return;
    this.favorites.signal.set(favorites.filter((favorite) => favorite !== show.ids.trakt));
    this.favorites.sync();
  }

  searchForAddedShows(query: string): Show[] {
    const queryLowerCase = query.toLowerCase();
    const showsSearched = this.showsTranslated().filter((show) =>
      show.title.toLowerCase().includes(queryLowerCase),
    );
    showsSearched.sort((a, b) =>
      a.title.toLowerCase().startsWith(queryLowerCase) &&
      !b.title.toLowerCase().startsWith(queryLowerCase)
        ? -1
        : 1,
    );
    return showsSearched;
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.showsWatched() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showsHidden() });
    this.showProgressCache.clearCache();
    this.clearShowDetailCache();
  }

  getShowWatchedIndex(show: Show): number {
    return this.showsWatched().findIndex(
      (showWatched) => showWatched.show.ids.trakt === show.ids.trakt,
    );
  }

  moveShowWatchedToFront(showWatchedIndex: number): void {
    const current = this.showsWatched();
    if (showWatchedIndex <= 0 || showWatchedIndex >= current.length) return;
    const reordered = [...current];
    const [moved] = reordered.splice(showWatchedIndex, 1);
    reordered.unshift(moved);
    this.updateShowsWatched(reordered);
  }

  updateShowsWatched(showsWatched: ShowWatched[]): void {
    this.queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [...showsWatched]);
  }

  removeShowWatched(show: Show): void {
    const current = this.showsWatched();
    const showWatchedIndex = current.findIndex(
      (showWatched) => showWatched.show.ids.trakt === show.ids.trakt,
    );
    if (showWatchedIndex === -1) return;

    console.debug('removing show watched:', show.ids.trakt, current[showWatchedIndex]);
    const next = [...current];
    next.splice(showWatchedIndex, 1);
    this.updateShowsWatched(next);
  }

  updateShowsHidden(showsHidden: ShowHidden[]): void {
    this.queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), [...showsHidden]);
  }

  markShowWatched(show: Show): void {
    const current = this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched());
    if (!current) return;
    const now = new Date().toISOString();
    const index = current.findIndex((item) => item.show.ids.trakt === show.ids.trakt);
    if (index !== -1) {
      const existing = current[index];
      const next = [...current];
      next.splice(index, 1);
      next.unshift({ ...existing, last_watched_at: now, last_updated_at: now });
      this.updateShowsWatched(next);
      return;
    }
    this.updateShowsWatched([
      {
        show,
        last_watched_at: now,
        last_updated_at: now,
        plays: 1,
        reset_at: null,
        seasons: [],
      },
      ...current,
    ]);
  }
}
