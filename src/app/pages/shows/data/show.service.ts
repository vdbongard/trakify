import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable } from 'rxjs';
import { QueryClient } from '@tanstack/angular-query';
import { fetchParsed } from '@helper/fetchParsed';
import { ListService } from '../../lists/data/list.service';
import { TranslationService } from './translation.service';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS, TIER_2_GC_TIME } from '@shared/query-persistence';
import type { StageSyncOptions } from '@type/Sync';
import { createNon404Retry } from '@helper/queryRetry';
import { TRAKT_PAGE_SIZE } from '@constants';
import { markEpisodeWatched, unmarkEpisodeWatched } from '@helper/episodes';
import { isNextEpisodeOrLater } from '@helper/shows';
import { requestPagesUntilEmpty } from '@helper/requestPagesUntilEmpty';
import { sum } from '@helper/sum';
import { isFuture } from 'date-fns';
import { rateLimit } from '@operator/rateLimit';
import { LocalStorage } from '@type/Enum';
import {
  AnticipatedShow,
  anticipatedShowSchema,
  Episode,
  EpisodeFull,
  EpisodeProgress,
  Period,
  RecommendedShow,
  recommendedShowSchema,
  SeasonProgress,
  Show,
  ShowHidden,
  ShowPeople,
  showPeopleSchema,
  showHiddenSchema,
  ShowProgress,
  ShowProgressCompact,
  showProgressSchema,
  ShowProgressOverview,
  showProgressOverviewSchema,
  showSchema,
  ShowSearch,
  showSearchSchema,
  ShowWatched,
  ShowWatchedOrPlayedAll,
  showWatchedOrPlayedAllSchema,
  showWatchedSchema,
  TrendingShow,
  trendingShowSchema,
} from '@type/Trakt';
import type {
  AddToHistoryResponse,
  AddToUsersResponse,
  RemoveFromHistoryResponse,
  RemoveFromUsersResponse,
} from '@type/TraktResponse';
import { parseResponse } from '@operator/parseResponse';
import { API } from '@shared/api';
import { toUrl } from '@helper/toUrl';
import { SyncDataService } from '@services/sync-data.service';

export type ShowsProgressOverviewMap = Record<string, ShowProgressCompact | undefined>;

export interface ShowTierQueryOptions<TKey extends readonly unknown[], TData> {
  queryKey: TKey;
  queryFn: () => Promise<TData>;
  enabled?: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

export type ShowsWatchedQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsWatched>,
  ShowWatched[]
>;

export type ShowsHiddenQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsHidden>,
  ShowHidden[]
>;

export type ShowsProgressOverviewQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsProgressOverview>,
  ShowsProgressOverviewMap
>;

export type ShowProgressQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showProgress>,
  ShowProgress
> & {
  enabled: boolean;
};

const SHOWS_WATCHED_KEY_PREFIX = queryKeys.showsWatched()[0];
const SHOWS_HIDDEN_KEY_PREFIX = queryKeys.showsHidden()[0];
const SHOWS_PROGRESS_OVERVIEW_KEY_PREFIX = queryKeys.showsProgressOverview()[0];
const SHOW_PROGRESS_KEY_PREFIX = queryKeys.showProgresses()[0];

const TIER_2_SHOW_PROGRESS_DEFAULTS = {
  staleTime: Infinity,
  gcTime: TIER_2_GC_TIME,
  refetchOnWindowFocus: false,
  meta: { persist: true as const },
};

function isSameNextEpisode(a: Episode | null | undefined, b: Episode | null | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.season === b.season && a.number === b.number && a.ids?.trakt === b.ids?.trakt;
}

function hasProgressSummaryChanged(
  overview: ShowProgressCompact | undefined,
  detail: ShowProgress,
): boolean {
  if (!overview) {
    return detail.completed > 0;
  }

  return (
    overview.aired !== detail.aired ||
    overview.completed !== detail.completed ||
    (overview.last_watched_at ?? null) !== (detail.last_watched_at ?? null) ||
    !isSameNextEpisode(overview.next_episode, detail.next_episode)
  );
}

export interface ShowQueryOptions {
  queryKey: ReturnType<typeof queryKeys.show>;
  queryFn: () => Promise<Show>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: (failureCount: number, error: Error) => boolean;
  meta: { persist: true };
}

@Injectable({
  providedIn: 'root',
})
export class ShowService {
  http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly destroyRef = inject(DestroyRef);
  listService = inject(ListService);
  translationService = inject(TranslationService);
  syncDataService = inject(SyncDataService);

  activeShow = signal<Show | undefined>(undefined);

  favorites = this.syncDataService.syncArray<number>({
    localStorageKey: LocalStorage.FAVORITES,
  });

  private readonly showsWatchedVersion = signal(0);
  private readonly showsHiddenVersion = signal(0);
  private readonly showsProgressOverviewVersion = signal(0);
  private readonly showProgressVersion = signal(0);

  constructor() {
    this.registerQueryDefaults();

    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== 'updated' &&
        event.type !== 'removed' &&
        !(event.type === 'added' && event.query.state.data !== undefined)
      ) {
        return;
      }

      const key = event.query.queryKey[0];
      if (key === SHOWS_WATCHED_KEY_PREFIX) {
        this.showsWatchedVersion.update((version) => version + 1);
      } else if (key === SHOWS_HIDDEN_KEY_PREFIX) {
        this.showsHiddenVersion.update((version) => version + 1);
      } else if (key === SHOWS_PROGRESS_OVERVIEW_KEY_PREFIX) {
        this.showsProgressOverviewVersion.update((version) => version + 1);
      } else if (key === SHOW_PROGRESS_KEY_PREFIX) {
        this.showProgressVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  private registerQueryDefaults(): void {
    this.queryClient.setQueryDefaults(queryKeys.showsWatched(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showsHidden(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showsProgressOverview(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showProgresses(), TIER_2_SHOW_PROGRESS_DEFAULTS);
  }

  showsWatchedQueryOptions(): ShowsWatchedQueryOptions {
    return {
      queryKey: queryKeys.showsWatched(),
      queryFn: (): Promise<ShowWatched[]> => this.requestShowsWatched(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  showsHiddenQueryOptions(): ShowsHiddenQueryOptions {
    return {
      queryKey: queryKeys.showsHidden(),
      queryFn: (): Promise<ShowHidden[]> => this.requestShowsHidden(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  showsProgressOverviewQueryOptions(): ShowsProgressOverviewQueryOptions {
    return {
      queryKey: queryKeys.showsProgressOverview(),
      queryFn: (): Promise<ShowsProgressOverviewMap> => this.requestShowsProgressOverview(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  showProgressQueryOptions(showIdTrakt: number | undefined): ShowProgressQueryOptions {
    return {
      queryKey: queryKeys.showProgress(showIdTrakt),
      queryFn: (): Promise<ShowProgress> => this.requestShowProgress(showIdTrakt!),
      enabled: showIdTrakt != null,
      ...TIER_2_SHOW_PROGRESS_DEFAULTS,
    };
  }

  readonly showsWatched = computed<ShowWatched[]>(() => {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) ?? [];
  });

  readonly showsHidden = computed<ShowHidden[]>(() => {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) ?? [];
  });

  readonly showsProgressOverview = computed<ShowsProgressOverviewMap>(() => {
    this.showsProgressOverviewVersion();
    return (
      this.queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview()) ??
      {}
    );
  });

  hasShowsWatchedCache(): boolean {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) !== undefined;
  }

  hasShowsHiddenCache(): boolean {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) !== undefined;
  }

  hasShowsProgressOverviewCache(): boolean {
    this.showsProgressOverviewVersion();
    return (
      this.queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview()) !==
      undefined
    );
  }

  getShowProgressOverview(showIdTrakt: number): ShowProgressCompact | undefined {
    return this.showsProgressOverview()[String(showIdTrakt)];
  }

  getCachedShowProgress(showIdTrakt: number): ShowProgress | undefined {
    this.showProgressVersion();
    return this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showIdTrakt));
  }

  isShowProgressInvalidated(showIdTrakt: number): boolean {
    this.showProgressVersion();
    return (
      this.queryClient.getQueryState(queryKeys.showProgress(showIdTrakt))?.isInvalidated ?? false
    );
  }

  getShowProgress(show: Show): ShowProgress | undefined {
    return (
      this.getCachedShowProgress(show.ids.trakt) ?? this.getShowProgressOverview(show.ids.trakt)
    );
  }

  async syncShowsWatched(options?: StageSyncOptions): Promise<ShowWatched[]> {
    if (options?.stage) {
      const showsWatched = await this.requestShowsWatched();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsWatched(), showsWatched);
      });
      return showsWatched;
    }

    return this.queryClient.fetchQuery({
      ...this.showsWatchedQueryOptions(),
      staleTime: 0,
    });
  }

  async syncShowsHidden(options?: StageSyncOptions): Promise<ShowHidden[]> {
    if (options?.stage) {
      const showsHidden = await this.requestShowsHidden();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsHidden(), showsHidden);
      });
      return showsHidden;
    }

    return this.queryClient.fetchQuery({
      ...this.showsHiddenQueryOptions(),
      staleTime: 0,
    });
  }

  async syncShowsProgress(options?: StageSyncOptions): Promise<ShowsProgressOverviewMap> {
    if (options?.stage) {
      const overview = await this.requestShowsProgressOverview();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsProgressOverview(), overview);
        this.invalidateStaleShowProgressDetails(overview);
      });
      return overview;
    }

    const overview = await this.queryClient.fetchQuery({
      ...this.showsProgressOverviewQueryOptions(),
      staleTime: 0,
    });
    this.invalidateStaleShowProgressDetails(overview);
    return overview;
  }

  async syncShowProgress(
    showIdTrakt: number,
    options?: { force?: boolean },
  ): Promise<ShowProgress> {
    const queryOpts = this.showProgressQueryOptions(showIdTrakt);
    const progress = options?.force
      ? await this.queryClient.fetchQuery({ ...queryOpts, staleTime: 0 })
      : await this.queryClient.ensureQueryData(queryOpts);

    if (options?.force) {
      this.syncOverviewEntryFromDetail(showIdTrakt, progress);
    }

    return progress;
  }

  private invalidateStaleShowProgressDetails(overview: ShowsProgressOverviewMap): void {
    const detailQueries = this.queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.showProgresses() });

    for (const query of detailQueries) {
      const showId = query.queryKey[1];
      if (typeof showId !== 'number') continue;
      const detail = query.state.data as ShowProgress | undefined;
      if (!detail) continue;

      if (hasProgressSummaryChanged(overview[String(showId)], detail)) {
        void this.queryClient.invalidateQueries({ queryKey: queryKeys.showProgress(showId) });
      }
    }
  }

  private setShowProgressOverviewEntry(showIdTrakt: number, entry: ShowProgressCompact): void {
    this.queryClient.setQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
      (current) => ({
        ...current,
        [String(showIdTrakt)]: entry,
      }),
    );
  }

  private syncOverviewEntryFromDetail(showIdTrakt: number, detail: ShowProgress): void {
    const existing = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showIdTrakt)];
    if (!existing) return;

    this.setShowProgressOverviewEntry(showIdTrakt, {
      ...existing,
      aired: detail.aired,
      completed: detail.completed,
      last_episode: detail.last_episode,
      last_watched_at: detail.last_watched_at ?? null,
      next_episode: detail.next_episode ?? null,
    });
  }

  private requestShowsWatched(): Promise<ShowWatched[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowWatched>((page) =>
        this.http
          .get<ShowWatched[]>(toUrl(API.syncWatchedShows, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showWatchedSchema.array()), rateLimit()),
      ),
    );
  }

  private requestShowsHidden(): Promise<ShowHidden[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowHidden>((page) =>
        this.http
          .get<ShowHidden[]>(toUrl(API.showsHidden, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showHiddenSchema.array()), rateLimit()),
      ),
    );
  }

  private async requestShowsProgressOverview(): Promise<ShowsProgressOverviewMap> {
    const overviews = await lastValueFrom(
      requestPagesUntilEmpty<ShowProgressOverview>((page) =>
        this.http
          .get<ShowProgressOverview[]>(toUrl(API.syncProgressShows, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showProgressOverviewSchema.array()), rateLimit()),
      ),
    );

    const overviewMap: ShowsProgressOverviewMap = {};
    for (const overview of overviews) {
      overviewMap[String(overview.show.ids.trakt)] = {
        ...overview.progress,
        last_watched_at: overview.progress.last_watched_at ?? null,
      };
    }
    return overviewMap;
  }

  private requestShowProgress(showIdTrakt: number): Promise<ShowProgress> {
    return lastValueFrom(
      this.http
        .get<ShowProgress>(toUrl(API.showProgress, [showIdTrakt]))
        .pipe(parseResponse(showProgressSchema), rateLimit()),
    );
  }

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  showQueryOptions(slug: string | undefined): ShowQueryOptions {
    const normalizedSlug = slug?.trim() ?? '';
    return {
      queryKey: queryKeys.show(normalizedSlug),
      queryFn: (): Promise<Show> => this.requestShow(normalizedSlug),
      enabled: normalizedSlug.length > 0,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: { persist: true },
    };
  }

  fetchShow(showId: number | string): Promise<Show> {
    return this.queryClient.ensureQueryData(this.showQueryOptions(String(showId)));
  }

  clearShowDetailCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.shows() });
  }

  private async requestShow(showId: string): Promise<Show> {
    const show = await fetchParsed(this.http.get<Show>(toUrl(API.show, [showId])), showSchema);
    await this.translationService.ensureShowsTranslations([show]);
    return show;
  }

  fetchShowPeople(showId: number): Promise<ShowPeople> {
    return fetchParsed(
      this.http.get<ShowPeople>(toUrl(API.showPeople, [showId])),
      showPeopleSchema,
    );
  }

  async fetchSearchForShows(query: string, page: number, limit: number): Promise<ShowSearch[]> {
    const shows = await fetchParsed(
      this.http.get<ShowSearch[]>(toUrl(API.showSearch, [query, page, limit])),
      showSearchSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  async fetchTrendingShows(): Promise<TrendingShow[]> {
    const shows = await fetchParsed(
      this.http.get<TrendingShow[]>(API.showsTrending),
      trendingShowSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  async fetchPopularShows(): Promise<Show[]> {
    const shows = await fetchParsed(this.http.get<Show[]>(API.showsPopular), showSchema.array());
    await this.translationService.ensureShowsTranslations(shows);
    return shows;
  }

  async fetchRecommendedShows(): Promise<RecommendedShow[]> {
    const shows = await fetchParsed(
      this.http.get<RecommendedShow[]>(API.showsRecommended),
      recommendedShowSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  async fetchAnticipatedShows(): Promise<AnticipatedShow[]> {
    const shows = await fetchParsed(
      this.http.get<AnticipatedShow[]>(API.showsAnticipated),
      anticipatedShowSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  async fetchWatchedShows(period: Period): Promise<ShowWatchedOrPlayedAll[]> {
    const shows = await fetchParsed(
      this.http.get<ShowWatchedOrPlayedAll[]>(toUrl(API.showsWatched, [period])),
      showWatchedOrPlayedAllSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  async fetchPlayedShows(period: Period): Promise<ShowWatchedOrPlayedAll[]> {
    const shows = await fetchParsed(
      this.http.get<ShowWatchedOrPlayedAll[]>(toUrl(API.showsPlayed, [period])),
      showWatchedOrPlayedAllSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  addShowAsSeen(show: Show): Observable<AddToHistoryResponse> {
    return this.http.post<AddToHistoryResponse>(API.syncHistory, {
      shows: [show],
    });
  }

  removeShowAsSeen(show: Show): Observable<RemoveFromHistoryResponse> {
    return this.http.post<RemoveFromHistoryResponse>(API.syncHistoryRemove, {
      shows: [show],
    });
  }

  addShowHidden(show: Show): Observable<AddToUsersResponse> {
    return this.http.post<AddToUsersResponse>(API.showAddHidden, {
      shows: [show],
    });
  }

  removeShowHidden(show: Show): Observable<RemoveFromUsersResponse> {
    return this.http.post<RemoveFromUsersResponse>(API.showRemoveHidden, {
      shows: [show],
    });
  }

  isFavorite(show: Show): boolean {
    return this.favorites.s().includes(show.ids.trakt);
  }

  isHidden(show: Show): boolean {
    return this.showsHidden().some((showHidden) => showHidden.show.ids.trakt === show.ids.trakt);
  }

  addFavorite(show: Show): void {
    const favorites = this.favorites.s();
    if (favorites.includes(show.ids.trakt)) return;
    favorites.push(show.ids.trakt);
    this.favorites.sync();
  }

  removeFavorite(show: Show): void {
    let favorites = this.favorites.s();
    if (!favorites.includes(show.ids.trakt)) return;
    favorites = favorites.filter((favorite) => favorite !== show.ids.trakt);
    this.favorites.s.set([...favorites]);
    this.favorites.sync({ deferPublish: true });
  }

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

  showsTranslated = computed(() =>
    this.shows().map((show) => this.translationService.translateShow(show)),
  );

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

  removeShowProgress(showIdTrakt: number): void {
    const key = String(showIdTrakt);
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    );
    if (overview && key in overview) {
      console.debug('removing show progress overview:', showIdTrakt, overview[key]);
      const nextOverview: ShowsProgressOverviewMap = { ...overview };
      delete nextOverview[key];
      this.queryClient.setQueryData<ShowsProgressOverviewMap>(
        queryKeys.showsProgressOverview(),
        nextOverview,
      );
    }

    this.queryClient.removeQueries({ queryKey: queryKeys.showProgress(showIdTrakt) });
  }

  removeOrphanedProgress(activeShowIds: Iterable<number>): void {
    const activeIds = new Set(activeShowIds);

    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    );
    if (overview) {
      let isChanged = false;
      const nextOverview: ShowsProgressOverviewMap = {};
      for (const [showIdString, progress] of Object.entries(overview)) {
        const showId = Number(showIdString);
        if (progress && activeIds.has(showId)) {
          nextOverview[showIdString] = progress;
        } else {
          isChanged = true;
        }
      }
      if (isChanged) {
        this.queryClient.setQueryData<ShowsProgressOverviewMap>(
          queryKeys.showsProgressOverview(),
          nextOverview,
        );
      }
    }

    this.queryClient.removeQueries({
      queryKey: queryKeys.showProgresses(),
      predicate: (query) => {
        const showId = query.queryKey[1];
        return typeof showId === 'number' && !activeIds.has(showId);
      },
    });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.showsWatched() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showsHidden() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showsProgressOverview() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showProgresses() });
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

  markEpisodeSeen(show: Show, episode: Episode): boolean {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));

    if (!overview && !detail) return false;

    const advanceNeeded = Boolean(
      (detail && isNextEpisodeOrLater(detail, episode)) ||
      (overview && isNextEpisodeOrLater(overview, episode)),
    );

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      markEpisodeWatched(nextOverview, episode);
      this.setShowProgressOverviewEntry(showId, nextOverview);
    }

    if (detail) {
      const now = new Date().toISOString();
      const nextDetail: ShowProgress = {
        ...detail,
        ...(detail.seasons
          ? {
              seasons: detail.seasons.map((season) => {
                if (season.number !== episode.season) return season;
                const completed = season.completed + 1;
                const aired = Math.max(season.aired, completed);
                const hasEpisode = season.episodes.some((e) => e.number === episode.number);
                const episodes = hasEpisode
                  ? season.episodes.map((e) =>
                      e.number === episode.number
                        ? { ...e, completed: true, last_watched_at: now }
                        : e,
                    )
                  : [
                      ...season.episodes,
                      { number: episode.number, completed: true, last_watched_at: now },
                    ];
                return { ...season, completed, aired, episodes };
              }),
            }
          : {}),
      };
      markEpisodeWatched(nextDetail, episode);
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    }

    return advanceNeeded;
  }

  unmarkEpisodeSeen(show: Show, episode: Episode): void {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));

    if (!overview && !detail) return;

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      unmarkEpisodeWatched(nextOverview, episode);
      this.setShowProgressOverviewEntry(showId, nextOverview);
    }

    if (detail) {
      const nextDetail: ShowProgress = {
        ...detail,
        ...(detail.seasons
          ? {
              seasons: detail.seasons.map((season) => {
                if (season.number !== episode.season) return season;
                return {
                  ...season,
                  completed: Math.max(season.completed - 1, 0),
                  episodes: season.episodes.map((e) =>
                    e.number === episode.number ? { ...e, completed: false } : e,
                  ),
                };
              }),
            }
          : {}),
      };
      unmarkEpisodeWatched(nextDetail, episode);
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    }
  }

  setNextEpisode(show: Show, nextEpisode: Episode | null): void {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    if (overview) {
      this.setShowProgressOverviewEntry(showId, { ...overview, next_episode: nextEpisode });
    }

    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (detail) {
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), {
        ...detail,
        next_episode: nextEpisode,
      });
    }
  }

  clearNextEpisode(show: Show): void {
    this.setNextEpisode(show, null);
  }

  reconcileAiredEntries(showsEpisodes: Record<string, EpisodeFull | undefined>): void {
    const detailQueries = this.queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.showProgresses() });

    for (const query of detailQueries) {
      const showId = query.queryKey[1];
      if (typeof showId !== 'number') continue;
      const showProgress = query.state.data as ShowProgress | undefined;
      if (!showProgress) continue;

      const nextEpisode = Object.entries(showsEpisodes).find(([episodeId]) =>
        episodeId.startsWith(`${showId}-`),
      );
      if (!nextEpisode?.[1]?.first_aired || isFuture(new Date(nextEpisode[1].first_aired))) {
        continue;
      }

      const episodeData = nextEpisode[1];
      const existingSeasons = showProgress.seasons ?? [];
      const existingSeason = existingSeasons.find((season) => season.number === episodeData.season);
      const existingEpisode = existingSeason?.episodes.find(
        (episode) => episode.number === episodeData.number,
      );
      if (existingEpisode) continue;

      const episodeProgressNew: EpisodeProgress = {
        number: episodeData.number,
        completed: false,
        last_watched_at: null,
      };

      const nextSeasons: SeasonProgress[] = existingSeason
        ? existingSeasons.map((season) => {
            if (season.number !== episodeData.season) return season;
            const episodes = [...season.episodes, episodeProgressNew];
            return {
              ...season,
              episodes,
              aired: Math.max(season.aired, episodes.length),
            };
          })
        : [
            ...existingSeasons,
            {
              aired: 1,
              completed: 0,
              episodes: [episodeProgressNew],
              number: episodeData.season,
              title: null,
            },
          ];

      const nextAired = sum(
        nextSeasons.filter((season) => season.number !== 0).map((season) => season.aired),
      );
      const updatedProgress: ShowProgress = {
        ...showProgress,
        seasons: nextSeasons,
        aired: Math.max(showProgress.aired, nextAired),
      };

      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), updatedProgress);

      const overviewEntry = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
        queryKeys.showsProgressOverview(),
      )?.[String(showId)];
      if (overviewEntry && updatedProgress.aired > overviewEntry.aired) {
        this.setShowProgressOverviewEntry(showId, {
          ...overviewEntry,
          aired: updatedProgress.aired,
        });
      }
    }
  }
}
