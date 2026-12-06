import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { type InfiniteData, QueryClient } from '@tanstack/angular-query';
import { z } from 'zod';
import { API } from '@shared/api';
import { HISTORY_PAGE_SIZE } from '@constants';
import { fetchParsed } from '@helper/fetchParsed';
import { uniqueEpisodePlays } from '@helper/history';
import { toUrl } from '@helper/toUrl';
import { wait } from '@helper/wait';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import { TmdbEpisodeQueryOptions, TmdbService } from './tmdb.service';
import { TranslationService } from './translation.service';
import type { TmdbEpisode } from '@type/Tmdb';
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
      queryFn: ({ pageParam }): Promise<HistoryPlay[]> =>
        this.fetchPlaysWithTranslations(pageParam),
      initialPageParam: 1,
      getNextPageParam: (lastPage, _pages, lastPageParam): number | undefined =>
        lastPage.length === HISTORY_PAGE_SIZE ? lastPageParam + 1 : undefined,
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  private async fetchPlaysWithTranslations(page: number): Promise<HistoryPlay[]> {
    const plays = await this.fetchPlays(page);
    await this.ensurePlaysTranslations(plays);
    return plays;
  }

  private async ensurePlaysTranslations(plays: HistoryPlay[]): Promise<void> {
    await Promise.all([
      this.translationService.ensureShowsTranslations(plays.map((play) => play.show)),
      this.translationService.ensureEpisodesTranslations(
        plays.map((play) => ({
          show: play.show,
          season: play.episode.season,
          episode: play.episode.number,
        })),
      ),
    ]);
  }

  episodeQueryOptions(play: HistoryPlay, language?: string): TmdbEpisodeQueryOptions {
    const baseOptions = this.tmdbService.tmdbEpisodeQueryOptions(
      play.show.ids.tmdb,
      play.episode.season,
      play.episode.number,
    );
    return {
      ...baseOptions,
      queryFn: (): Promise<TmdbEpisode> => this.fetchEpisode(play, baseOptions.queryFn, language),
    };
  }

  async warmFirstPage(language: string): Promise<void> {
    await Promise.race([this.loadFirstPage(language), wait(WARM_TIMEOUT_MS)]).catch(
      () => undefined,
    );
  }

  private async loadFirstPage(language: string): Promise<void> {
    const plays = await this.queryClient.ensureInfiniteQueryData(this.playsQueryOptions());

    await Promise.all(
      uniqueEpisodePlays(plays.pages[0] ?? []).map((play) =>
        this.queryClient
          .ensureQueryData(this.episodeQueryOptions(play, language))
          .catch(() => undefined),
      ),
    );
  }

  private async fetchEpisode(
    play: HistoryPlay,
    fetchTmdbEpisode: () => Promise<TmdbEpisode>,
    language?: string,
  ): Promise<TmdbEpisode> {
    const { show, episode } = play;
    await this.translationService
      .ensureEpisodeTranslation(show, episode.season, episode.number, {
        ...(language ? { language } : {}),
      })
      .catch(() => undefined);
    return fetchTmdbEpisode();
  }
}
