import { formatDate } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { SHOWS_PAGE_SIZE } from '@constants';
import { ConfigService } from '@core/config/config.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { queryKeys } from '@core/query/query-keys';
import type { ShowMeta, ShowWithMeta } from '@type/Chip';
import type { TaggedInfiniteQueryOptions } from '@type/Query';
import type { Period } from '@type/trakt/common';
import type {
  AnticipatedShow,
  RecommendedShow,
  ShowWatchedOrPlayedAll,
  TrendingShow,
} from '@type/trakt/discovery';
import { ShowDiscoveryApiService } from './show-discovery.api.service';

@Injectable({
  providedIn: 'root',
})
export class ShowsDiscoveryService {
  private readonly showDiscoveryApi = inject(ShowDiscoveryApiService);
  private readonly configService = inject(ConfigService);
  private readonly queryClient = inject(QueryClient);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });

  watchedShowsQueryOptions(
    enabled = true,
  ): TaggedInfiniteQueryOptions<ShowWithMeta[], ReturnType<typeof queryKeys.watchedShows>> {
    return this.showDiscoveryApi.discoveryShowsQueryOptions(
      queryKeys.watchedShows(),
      enabled,
      (page) => this.fetchWatchedShows('weekly', page),
      { persist: true },
    );
  }

  async prefetchWeeklyShows(): Promise<void> {
    await this.queryPersistence?.whenRestored();
    await this.queryClient.prefetchInfiniteQuery(this.watchedShowsQueryOptions());
  }

  async fetchWatchedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchWatchedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getWatchedShowMeta(show) }));
  }

  getWatchedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.watcher_count === null) return [];
    return [{ name: `${this.formatNumber(show.watcher_count)} watched` }];
  }

  async fetchAnticipatedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchAnticipatedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getAnticipatedShowMeta(show) }));
  }

  getAnticipatedShowMeta(show: AnticipatedShow): ShowMeta[] {
    const listCount = this.formatNumber(show.list_count);
    const firstAired = this.formatDate(show.show.first_aired);
    return [{ name: `${listCount} lists • ${firstAired}` }];
  }

  async fetchTrendingShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchTrendingShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getTrendingShowMeta(show) }));
  }

  getTrendingShowMeta(show: TrendingShow): ShowMeta[] {
    return [{ name: `${this.formatNumber(show.watchers)} watchers` }];
  }

  async fetchPopularShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchPopularShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ show, meta: [] }));
  }

  async fetchRecommendedShows(page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchRecommendedShows(page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getRecommendedShowMeta(show) }));
  }

  getRecommendedShowMeta(show: RecommendedShow): ShowMeta[] {
    return [{ name: `Score ${show.user_count}` }];
  }

  async fetchPlayedShows(period: Period, page: number): Promise<ShowWithMeta[]> {
    const shows = await this.showDiscoveryApi.fetchPlayedShows(period, page, SHOWS_PAGE_SIZE);
    return shows.map((show) => ({ ...show, meta: this.getPlayedShowMeta(show) }));
  }

  getPlayedShowMeta(show: ShowWatchedOrPlayedAll): ShowMeta[] {
    if (show.play_count === null) return [];
    return [{ name: `${this.formatNumber(show.play_count)} played` }];
  }

  searchForShow(searchValue: string, page = 1): Promise<ShowWithMeta[]> {
    return this.showDiscoveryApi.fetchSearchForShows(searchValue, page, SHOWS_PAGE_SIZE);
  }

  formatNumber(value: number): string {
    const language = this.configService.config.signal().language;
    return new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(value);
  }

  formatDate(date?: string | null): string {
    if (!date) return '';
    return formatDate(date, 'd. MMM. yyyy', 'en-US');
  }
}
