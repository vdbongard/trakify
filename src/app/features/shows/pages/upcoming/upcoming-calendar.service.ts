import { computed, inject, Injectable, signal } from '@angular/core';
import { injectInfiniteQuery, injectQueries, QueryClient } from '@tanstack/angular-query';
import { UPCOMING_PAGES_TO_FETCH } from '@constants';
import { ConfigService } from '@core/config/config.service';
import type { queryKeys } from '@core/query/query-keys';
import type { TaggedQueryOptions } from '@type/Query';
import type { ShowInfo } from '@type/Show';
import type { EpisodeAiring } from '@type/trakt/show';
import { EpisodeApiService } from '@core/data/episodes/episode.api.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { TranslationApiService } from '@core/data/translations/translation.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import type { TranslationEntry } from '@core/data/translations/translation.types';
import {
  tmdbKey,
  toUpcomingShowInfo,
  translationKey,
  uniqueTmdbShows,
  uniqueTranslations,
} from './upcoming.helpers';

@Injectable()
export class UpcomingCalendarService {
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly translationService = inject(TranslationService);
  private readonly translationApi = inject(TranslationApiService);
  private readonly configService = inject(ConfigService);
  private readonly queryClient = inject(QueryClient);

  readonly upcomingEpisodesQuery = injectInfiniteQuery(() =>
    this.episodeApi.upcomingEpisodesQueryOptions(),
  );

  readonly episodeTranslationQueries = injectQueries(() => {
    const language = this.configService.config.signal().language;
    return {
      queries: this.uniqueTranslationAirings().map((airing) =>
        this.episodeTranslationOptions(airing, language),
      ),
    };
  });

  readonly tmdbShowQueries = injectQueries(() => {
    const language = this.configService.config.signal().language;
    return {
      queries: this.uniqueTmdbAirings().map((airing) =>
        this.tmdbApi.tmdbShowQueryOptions(airing.show, language),
      ),
    };
  });

  readonly isFetchingInitialPages = signal(false);

  readonly airings = computed(() => this.upcomingEpisodesQuery.data()?.pages.flat() ?? []);

  private readonly uniqueTranslationAirings = computed<EpisodeAiring[]>(() =>
    uniqueTranslations(this.airings(), this.configService.config.signal().language),
  );

  private readonly uniqueTmdbAirings = computed<EpisodeAiring[]>(() =>
    uniqueTmdbShows(this.airings(), this.configService.config.signal().language),
  );

  readonly showInfos = computed<ShowInfo[][] | undefined>(() => {
    const pages = this.upcomingEpisodesQuery.data()?.pages;
    if (!pages) return undefined;
    const language = this.configService.config.signal().language;
    const translationResults = this.episodeTranslationQueries();
    const translationsByKey = new Map(
      this.uniqueTranslationAirings().map((airing, index) => [
        translationKey(airing, language),
        translationResults[index]?.data() ?? undefined,
      ]),
    );

    const tmdbResults = this.tmdbShowQueries();
    const tmdbByKey = new Map(
      this.uniqueTmdbAirings().map((airing, index) => [
        tmdbKey(airing, language),
        tmdbResults[index]?.data(),
      ]),
    );

    return pages.map((page) =>
      page.map((airing) =>
        toUpcomingShowInfo(
          airing,
          this.translationService.getShowTranslation(airing.show),
          translationsByKey.get(translationKey(airing, language)),
          tmdbByKey.get(tmdbKey(airing, language)) ?? null,
        ),
      ),
    );
  });

  readonly hasNextPage = this.upcomingEpisodesQuery.hasNextPage;
  readonly isFetchingNextPage = this.upcomingEpisodesQuery.isFetchingNextPage;

  retryUpcomingQuery(): void {
    if (this.upcomingEpisodesQuery.isFetchNextPageError()) {
      void this.upcomingEpisodesQuery.fetchNextPage();
    } else {
      void this.upcomingEpisodesQuery.refetch();
    }
  }

  async fetchPages(): Promise<void> {
    const cachedPages = this.upcomingEpisodesQuery.data()?.pages.length ?? 0;
    const pagesToLoad = UPCOMING_PAGES_TO_FETCH - cachedPages;
    if (pagesToLoad <= 0) return;

    this.isFetchingInitialPages.set(true);
    try {
      for (let page = 0; page < pagesToLoad; page++) {
        const result = await this.upcomingEpisodesQuery.fetchNextPage();
        if (!result.isError) await this.warmPage(result.data?.pages.at(-1) ?? []);
      }
    } finally {
      this.isFetchingInitialPages.set(false);
    }
  }

  private episodeTranslationOptions(
    airing: EpisodeAiring,
    language: string,
  ): TaggedQueryOptions<TranslationEntry, ReturnType<typeof queryKeys.episodeTranslation>> {
    return this.translationApi.episodeTranslationQueryOptions(
      airing.show.ids.trakt,
      airing.episode.season,
      airing.episode.number,
      language,
    );
  }

  private async warmPage(airings: EpisodeAiring[]): Promise<void> {
    if (airings.length === 0) return;

    const language = this.configService.config.signal().language;
    const translations = uniqueTranslations(airings, language);
    const tmdbShows = uniqueTmdbShows(airings, language);

    await Promise.allSettled([
      ...translations.map((airing) =>
        this.queryClient.query({
          ...this.episodeTranslationOptions(airing, language),
          staleTime: 'static',
        }),
      ),
      ...tmdbShows.map((airing) =>
        this.queryClient.query({
          ...this.tmdbApi.tmdbShowQueryOptions(airing.show, language),
          staleTime: 'static',
        }),
      ),
    ]);
  }
}
