import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { infiniteQueryOptions } from '@tanstack/angular-query';
import { lastValueFrom, of } from 'rxjs';
import type { ZodType } from '@shared/zod';
import { fetchParsed } from '@helper/fetchParsed';
import { consumePrefetchedWeeklyShows } from '@helper/prefetchWeeklyShows';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { DISCOVERY_STALE_TIME, SHOWS_PAGE_SIZE, TIER_2_GC_TIME } from '@constants';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { ShowWithMeta } from '@type/Chip';
import type { TaggedInfiniteQueryOptions } from '@type/Query';
import type { Period } from '@type/trakt/common';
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
import { Show, showSchema } from '@type/trakt/show';
import { TranslationService } from './translation.service';

@Injectable({
  providedIn: 'root',
})
export class ShowDiscoveryApiService {
  private readonly http = inject(HttpClient);
  private readonly translationService = inject(TranslationService);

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
    options?: { persist?: boolean },
  ): TaggedInfiniteQueryOptions<ShowWithMeta[], TKey> {
    return infiniteQueryOptions({
      enabled,
      queryKey,
      queryFn: ({ pageParam }): Promise<ShowWithMeta[]> => fetchPage(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _allPages, lastPageParam): number | undefined =>
        lastPage.length === SHOWS_PAGE_SIZE ? lastPageParam + 1 : undefined,
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
      ...(options?.persist
        ? {
            gcTime: TIER_2_GC_TIME,
            meta: { persist: true as const },
          }
        : {}),
    });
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
    void this.translationService.ensureShowsTranslations(shows);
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
        void this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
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

  private async fetchWrappedShowsPage<T extends { show: Show }>(
    url: string,
    schema: ZodType<T[]>,
  ): Promise<T[]> {
    const shows = await fetchParsed(this.http.get<T[]>(url), schema);
    void this.translationService.ensureShowsTranslations(shows.map((show) => show.show));
    return shows;
  }
}
