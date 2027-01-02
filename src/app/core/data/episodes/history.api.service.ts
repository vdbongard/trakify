import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { infiniteQueryOptions, QueryClient } from '@tanstack/angular-query';
import * as z from '@core/http/zod';
import { API } from '@core/http/api';
import { HISTORY_PAGE_SIZE, TIER_1_QUERY_DEFAULTS } from '@constants';
import { fetchParsed } from '@core/http/fetch-parsed';
import { uniqueEpisodePlays, uniqueShowsWithTmdb } from './history.helpers';
import { toUrl } from '@core/http/to-url';
import { queryKeys } from '@core/query/query-keys';
import type { TaggedInfiniteQueryOptions } from '@type/Query';
import { HistoryPlay, historyPlaySchema } from '@type/trakt/show';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { TranslationService } from '@core/data/translations/translation.service';

@Injectable({
  providedIn: 'root',
})
export class HistoryApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly tmdbService = inject(TmdbService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly translationService = inject(TranslationService);

  playsQueryOptions(): TaggedInfiniteQueryOptions<
    HistoryPlay[],
    ReturnType<typeof queryKeys.history>
  > {
    return infiniteQueryOptions({
      queryKey: queryKeys.history(),
      queryFn: ({ pageParam }): Promise<HistoryPlay[]> => this.fetchPlaysWithMetadata(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _pages, lastPageParam): number | undefined =>
        lastPage.length === HISTORY_PAGE_SIZE ? lastPageParam + 1 : undefined,
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  fetchPlays(page: number): Promise<HistoryPlay[]> {
    return fetchParsed(
      this.http.get<HistoryPlay[]>(toUrl(API.historyEpisodes, [page, HISTORY_PAGE_SIZE])),
      z.array(historyPlaySchema),
    );
  }

  async warmPlaysMetadata(plays: HistoryPlay[], language?: string): Promise<void> {
    if (plays.length === 0) return;

    const languageOption = language ? { language } : undefined;

    const blockingWarmTasks = [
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
      ...uniqueEpisodePlays(plays).map((play) =>
        this.queryClient
          .query({
            ...this.tmdbApi.tmdbEpisodeQueryOptions(
              play.show.ids.tmdb,
              play.episode.season,
              play.episode.number,
            ),
            staleTime: 'static',
          })
          .catch(() => undefined),
      ),
    ];

    for (const show of uniqueShowsWithTmdb(plays)) {
      void this.tmdbService.ensureTmdbShow(show, language).catch(() => undefined);
    }

    await Promise.all(blockingWarmTasks);
  }

  private async fetchPlaysWithMetadata(page: number): Promise<HistoryPlay[]> {
    const plays = await this.fetchPlays(page);
    await this.warmPlaysMetadata(plays);
    return plays;
  }
}
