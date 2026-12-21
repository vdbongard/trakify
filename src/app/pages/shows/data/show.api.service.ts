import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable, of } from 'rxjs';
import { infiniteQueryOptions, QueryClient, queryOptions } from '@tanstack/angular-query';
import type { ZodType } from '@shared/zod';
import { TranslationService } from './translation.service';
import { fetchParsed } from '@helper/fetchParsed';
import { consumePrefetchedWeeklyShows } from '@helper/prefetchWeeklyShows';
import { createNon404Retry } from '@helper/queryRetry';
import { requestPagesUntilEmpty } from '@helper/requestPagesUntilEmpty';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import {
  SHOWS_PAGE_SIZE,
  TIER_1_QUERY_DEFAULTS,
  TIER_2_GC_TIME,
  TIER_2_QUERY_DEFAULTS,
  TRAKT_PAGE_SIZE,
} from '@constants';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { ShowWithMeta } from '@type/Chip';
import type { TaggedInfiniteQueryOptions, TaggedQueryOptions } from '@type/Query';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import { Period } from '@type/trakt/common';
import {
  AnticipatedShow,
  anticipatedShowSchema,
  RecommendedShow,
  recommendedShowSchema,
  ShowSearch,
  showSearchSchema,
  ShowWatchedOrPlayedAll,
  showWatchedOrPlayedAllSchema,
  TrendingShow,
  trendingShowSchema,
} from '@type/trakt/discovery';
import {
  ShowProgress,
  ShowProgressOverview,
  showProgressOverviewSchema,
  showProgressSchema,
} from '@type/trakt/progress';
import {
  Show,
  ShowHidden,
  showHiddenSchema,
  ShowPeople,
  showPeopleSchema,
  showSchema,
  ShowWatched,
  showWatchedSchema,
} from '@type/trakt/show';
import type {
  AddToHistoryResponse,
  AddToUsersResponse,
  RemoveFromHistoryResponse,
  RemoveFromUsersResponse,
} from '@type/TraktResponse';

@Injectable({
  providedIn: 'root',
})
export class ShowApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly translationService = inject(TranslationService);

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  showsWatchedQueryOptions(): TaggedQueryOptions<
    ShowWatched[],
    ReturnType<typeof queryKeys.showsWatched>
  > {
    return queryOptions({
      queryKey: queryKeys.showsWatched(),
      queryFn: (): Promise<ShowWatched[]> => this.fetchShowsWatched(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showsHiddenQueryOptions(): TaggedQueryOptions<
    ShowHidden[],
    ReturnType<typeof queryKeys.showsHidden>
  > {
    return queryOptions({
      queryKey: queryKeys.showsHidden(),
      queryFn: (): Promise<ShowHidden[]> => this.fetchShowsHidden(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showsProgressOverviewQueryOptions(): TaggedQueryOptions<
    ShowsProgressOverviewMap,
    ReturnType<typeof queryKeys.showsProgressOverview>
  > {
    return queryOptions({
      queryKey: queryKeys.showsProgressOverview(),
      queryFn: (): Promise<ShowsProgressOverviewMap> => this.fetchShowsProgressOverview(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showProgressQueryOptions(
    showIdTrakt: number | undefined,
  ): TaggedQueryOptions<ShowProgress, ReturnType<typeof queryKeys.showProgress>> {
    return queryOptions({
      queryKey: queryKeys.showProgress(showIdTrakt),
      queryFn: (): Promise<ShowProgress> => this.requestShowProgress(showIdTrakt!),
      enabled: showIdTrakt != null,
      ...TIER_2_QUERY_DEFAULTS,
    });
  }

  showQueryOptions(
    slug: string | undefined,
  ): TaggedQueryOptions<Show, ReturnType<typeof queryKeys.show>> {
    const normalizedSlug = slug?.trim() ?? '';
    return queryOptions({
      queryKey: queryKeys.show(normalizedSlug),
      queryFn: (): Promise<Show> => this.requestShow(normalizedSlug),
      enabled: normalizedSlug.length > 0,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: { persist: true },
    });
  }

  showPeopleQueryOptions(
    showId: number | undefined,
  ): TaggedQueryOptions<ShowPeople, ReturnType<typeof queryKeys.showPeople>> {
    return queryOptions({
      queryKey: queryKeys.showPeople(showId),
      queryFn: (): Promise<ShowPeople> => this.fetchShowPeople(showId!),
      enabled: showId != null,
    });
  }

  searchedShowsQueryOptions(
    searchTerm: string | undefined,
    fetchPage: (searchValue: string, page: number) => Promise<ShowWithMeta[]>,
  ): TaggedInfiniteQueryOptions<ShowWithMeta[], ReturnType<typeof queryKeys.searchedShows>> {
    return infiniteQueryOptions({
      enabled: !!searchTerm,
      queryKey: queryKeys.searchedShows(searchTerm),
      queryFn: ({ pageParam }): Promise<ShowWithMeta[]> => fetchPage(searchTerm!, pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _allPages, lastPageParam): number | undefined =>
        lastPage.length === SHOWS_PAGE_SIZE ? lastPageParam + 1 : undefined,
      retry: 0,
      staleTime: 5 * 60 * 1000,
    });
  }

  discoveryShowsQueryOptions<TKey extends readonly unknown[]>(
    queryKey: TKey,
    enabled: boolean,
    fetchPage: (page: number) => Promise<ShowWithMeta[]>,
  ): TaggedInfiniteQueryOptions<ShowWithMeta[], TKey> {
    return infiniteQueryOptions({
      enabled,
      queryKey,
      queryFn: ({ pageParam }): Promise<ShowWithMeta[]> => fetchPage(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _allPages, lastPageParam): number | undefined =>
        lastPage.length === SHOWS_PAGE_SIZE ? lastPageParam + 1 : undefined,
    });
  }

  fetchShowsWatched(): Promise<ShowWatched[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowWatched>((page) =>
        this.http
          .get<ShowWatched[]>(toUrl(API.syncWatchedShows, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showWatchedSchema.array()), rateLimit()),
      ),
    );
  }

  fetchShowsHidden(): Promise<ShowHidden[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowHidden>((page) =>
        this.http
          .get<ShowHidden[]>(toUrl(API.showsHidden, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showHiddenSchema.array()), rateLimit()),
      ),
    );
  }

  async fetchShowsProgressOverview(): Promise<ShowsProgressOverviewMap> {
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

  fetchShowPeople(showId: number): Promise<ShowPeople> {
    return fetchParsed(
      this.http.get<ShowPeople>(toUrl(API.showPeople, [showId])),
      showPeopleSchema,
    );
  }

  fetchSearchForShows(query: string, page: number, limit: number): Promise<ShowSearch[]> {
    return this.fetchWrappedShowsPage(
      toUrl(API.showSearch, [query, page, limit]),
      showSearchSchema.array(),
    );
  }

  fetchTrendingShows(page: number, limit: number): Promise<TrendingShow[]> {
    return this.fetchWrappedShowsPage(
      toUrl(API.showsTrending, [page, limit]),
      trendingShowSchema.array(),
    );
  }

  async fetchPopularShows(page: number, limit: number): Promise<Show[]> {
    const shows = await fetchParsed(
      this.http.get<Show[]>(toUrl(API.showsPopular, [page, limit])),
      showSchema.array(),
    );
    await this.translationService.ensureShowsTranslations(shows);
    return shows;
  }

  fetchRecommendedShows(page: number, limit: number): Promise<RecommendedShow[]> {
    return this.fetchWrappedShowsPage(
      toUrl(API.showsRecommended, [page, limit]),
      recommendedShowSchema.array(),
    );
  }

  fetchAnticipatedShows(page: number, limit: number): Promise<AnticipatedShow[]> {
    return this.fetchWrappedShowsPage(
      toUrl(API.showsAnticipated, [page, limit]),
      anticipatedShowSchema.array(),
    );
  }

  async fetchWatchedShows(
    period: Period,
    page: number,
    limit: number,
  ): Promise<ShowWatchedOrPlayedAll[]> {
    const url = toUrl(API.showsWatched, [period, page, limit]);
    const prefetched = consumePrefetchedWeeklyShows(url);
    if (prefetched) {
      const raw = await prefetched;
      if (Array.isArray(raw)) {
        const shows = await lastValueFrom(
          of(raw as ShowWatchedOrPlayedAll[]).pipe(
            parseResponse(showWatchedOrPlayedAllSchema.array()),
          ),
        );
        await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
        return shows;
      }
    }

    return this.fetchWrappedShowsPage(url, showWatchedOrPlayedAllSchema.array());
  }

  fetchPlayedShows(period: Period, page: number, limit: number): Promise<ShowWatchedOrPlayedAll[]> {
    return this.fetchWrappedShowsPage(
      toUrl(API.showsPlayed, [period, page, limit]),
      showWatchedOrPlayedAllSchema.array(),
    );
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

  private async fetchWrappedShowsPage<T extends { show: Show }>(
    url: string,
    schema: ZodType<T[]>,
  ): Promise<T[]> {
    const shows = await fetchParsed(this.http.get<T[]>(url), schema);
    await this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }

  private requestShowProgress(showIdTrakt: number): Promise<ShowProgress> {
    return lastValueFrom(
      this.http
        .get<ShowProgress>(toUrl(API.showProgress, [showIdTrakt]))
        .pipe(parseResponse(showProgressSchema), rateLimit()),
    );
  }

  private async requestShow(showId: string): Promise<Show> {
    const show = await fetchParsed(this.http.get<Show>(toUrl(API.show, [showId])), showSchema);
    await this.translationService.ensureShowsTranslations([show]);
    return show;
  }
}
