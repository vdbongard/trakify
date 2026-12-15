import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { infiniteQueryOptions, QueryClient } from '@tanstack/angular-query';
import { z } from 'zod';
import { API } from '@shared/api';
import { HISTORY_PAGE_SIZE } from '@constants';
import { fetchParsed } from '@helper/fetchParsed';
import { uniqueEpisodePlays, uniqueShowsWithTmdb } from '@helper/history';
import { toUrl } from '@helper/toUrl';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import type { TaggedInfiniteQueryOptions } from '@type/Query';
import { HistoryPlay, historyPlaySchema } from '@type/Trakt';
import { TmdbService } from './tmdb.service';
import { TmdbApiService } from './tmdb.api.service';
import { TranslationService } from './translation.service';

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
            ...this.tmdbApi.tmdbEpisodeQueryOptions(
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

  private async fetchPlaysWithMetadata(page: number): Promise<HistoryPlay[]> {
    const plays = await this.fetchPlays(page);
    await this.warmPlaysMetadata(plays);
    return plays;
  }
}
