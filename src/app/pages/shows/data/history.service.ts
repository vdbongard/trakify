import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { type InfiniteData, QueryClient } from '@tanstack/angular-query';
import { z } from 'zod';
import { API } from '@shared/api';
import { HISTORY_PAGE_SIZE } from '@constants';
import { fetchParsed } from '@helper/fetchParsed';
import { uniqueEpisodePlays, uniqueShowsWithTmdb } from '@helper/history';
import { toUrl } from '@helper/toUrl';
import { wait } from '@helper/wait';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import { TmdbService } from './tmdb.service';
import { TranslationService } from './translation.service';
import { historyPlaySchema, HistoryPlay } from '@type/Trakt';

type PlaysQueryKey = ReturnType<typeof queryKeys.history>;

interface PlaysQueryOptions {
  queryKey: PlaysQueryKey;
  queryFn: (context: { pageParam: number }) => Promise<HistoryPlay[]>;
  initialPageParam: number;
  getNextPageParam: (
    lastPage: HistoryPlay[],
    pages: HistoryPlay[][],
    lastPageParam: number,
  ) => number | undefined;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

export function invalidateHistoryQuery(queryClient: QueryClient): void {
  queryClient.setQueryData<InfiniteData<HistoryPlay[], number>>(queryKeys.history(), (existing) =>
    existing && existing.pages.length > 1
      ? {
          pages: existing.pages.slice(0, 1),
          pageParams: existing.pageParams.slice(0, 1),
        }
      : existing,
  );
  void queryClient.invalidateQueries({ queryKey: queryKeys.history() });
}

const WARM_TIMEOUT_MS = 500;

@Injectable({
  providedIn: 'root',
})
export class HistoryService {
  http = inject(HttpClient);
  queryClient = inject(QueryClient);
  tmdbService = inject(TmdbService);
  translationService = inject(TranslationService);

  fetchPlays(page: number): Promise<HistoryPlay[]> {
    return fetchParsed(
      this.http.get<HistoryPlay[]>(toUrl(API.historyEpisodes, [page, HISTORY_PAGE_SIZE])),
      z.array(historyPlaySchema),
    );
  }

  playsQueryOptions(): PlaysQueryOptions {
    return {
      queryKey: queryKeys.history(),
      queryFn: ({ pageParam }): Promise<HistoryPlay[]> => this.fetchPlaysWithMetadata(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _pages, lastPageParam): number | undefined =>
        lastPage.length === HISTORY_PAGE_SIZE ? lastPageParam + 1 : undefined,
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  private async fetchPlaysWithMetadata(page: number): Promise<HistoryPlay[]> {
    const plays = await this.fetchPlays(page);
    await this.warmPlaysMetadata(plays);
    return plays;
  }

  private async warmPlaysMetadata(plays: HistoryPlay[], language?: string): Promise<void> {
    if (plays.length === 0) return;

    const languageOption = language ? { language } : undefined;

    await Promise.all([
      this.translationService.ensureShowsTranslations(
        plays.map((play) => play.show),
        languageOption,
      ),
      this.translationService.ensureEpisodesTranslations(
        plays.map((play) => ({
          show: play.show,
          season: play.episode.season,
          episode: play.episode.number,
        })),
        languageOption,
      ),
      ...uniqueShowsWithTmdb(plays).map((show) =>
        this.tmdbService.ensureTmdbShow(show, language).catch(() => undefined),
      ),
      ...uniqueEpisodePlays(plays).map((play) =>
        this.queryClient
          .query({
            ...this.tmdbService.tmdbEpisodeQueryOptions(
              play.show.ids.tmdb,
              play.episode.season,
              play.episode.number,
            ),
            staleTime: 'static',
          })
          .catch(() => undefined),
      ),
    ]);
  }

  async warmFirstPage(language: string): Promise<void> {
    await Promise.race([this.loadFirstPage(language), wait(WARM_TIMEOUT_MS)]).catch(
      () => undefined,
    );
  }

  private async loadFirstPage(language: string): Promise<void> {
    const plays = await this.queryClient.infiniteQuery({
      ...this.playsQueryOptions(),
      staleTime: 'static',
    });
    await this.warmPlaysMetadata(plays.pages[0] ?? [], language);
  }
}
