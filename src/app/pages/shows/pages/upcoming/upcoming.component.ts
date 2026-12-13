import { Component, computed, effect, inject, signal } from '@angular/core';
import { injectInfiniteQuery, injectQueries, QueryClient } from '@tanstack/angular-query';
import { EpisodeService } from '../../data/episode.service';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { formatDate } from '@angular/common';
import { ShowsComponent } from '@shared/components/shows/shows.component';
import { Router } from '@angular/router';
import { EpisodeAiring, EpisodeFull, Translation } from '@type/Trakt';
import { ShowInfo } from '@type/Show';
import { TmdbService } from '../../data/tmdb.service';
import { translated } from '@helper/translation';
import {
  type EpisodeTranslationQueryOptions,
  isDefaultLanguage,
  TranslationService,
} from '../../data/translation.service';
import { TmdbShow } from '@type/Tmdb';
import { addDays, isPast } from 'date-fns';
import { MatButton } from '@angular/material/button';
import { UpcomingFilter } from '@type/Enum';
import { ConfigService } from '@services/config.service';
import { ListService } from '../../../lists/data/list.service';
import { Config, FilterCategory } from '@type/Config';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { SyncService } from '@services/sync.service';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { queryKeys } from '@shared/query-keys';
import { dedupeByKey } from '@helper/dedupeByKey';

@Component({
  selector: 't-upcoming',
  imports: [SpinnerComponent, ShowsComponent, MatButton, ErrorText],
  templateUrl: './upcoming.component.html',
  styleUrl: './upcoming.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class UpcomingComponent {
  episodeService = inject(EpisodeService);
  tmdbService = inject(TmdbService);
  translationService = inject(TranslationService);
  configService = inject(ConfigService);
  listService = inject(ListService);
  router = inject(Router);
  queryClient = inject(QueryClient);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly syncService = inject(SyncService);

  readonly PAGES_TO_FETCH = 6;

  upcomingEpisodesQuery = injectInfiniteQuery(() => ({
    queryKey: ['upcomingEpisodes'],
    queryFn: async ({ pageParam }): Promise<EpisodeAiring[]> => {
      const airings = await this.episodeService.fetchCalendar(
        UPCOMING_DAYS,
        formatForTraktApi(addDays(new Date(), pageParam * UPCOMING_DAYS)),
      );
      return airings.filter((airing) => !isPast(airing.first_aired));
    },
    initialPageParam: 0,
    getNextPageParam: (_lastPage, _allPages, lastPageParam): number => lastPageParam + 1,
  }));

  airings = computed(() => this.upcomingEpisodesQuery.data()?.pages.flat() ?? []);

  private readonly refreshErrorNotice = effect(() => {
    if (!this.upcomingEpisodesQuery.data()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.upcomingEpisodesQuery.error()], () =>
      this.retryUpcomingQuery(),
    );
  });

  retryUpcomingQuery(): void {
    if (this.upcomingEpisodesQuery.isFetchNextPageError()) {
      void this.upcomingEpisodesQuery.fetchNextPage();
    } else {
      void this.upcomingEpisodesQuery.refetch();
    }
  }

  uniqueTranslationAirings = computed<EpisodeAiring[]>(() =>
    uniqueTranslations(this.airings(), this.configService.config.s().language),
  );

  uniqueTmdbAirings = computed<EpisodeAiring[]>(() =>
    uniqueTmdbShows(this.airings(), this.configService.config.s().language),
  );

  episodeTranslationQueries = injectQueries(() => {
    const language = this.configService.config.s().language;
    return {
      queries: this.uniqueTranslationAirings().map((airing) =>
        this.episodeTranslationOptions(airing, language),
      ),
    };
  });

  tmdbShowQueries = injectQueries(() => {
    const language = this.configService.config.s().language;
    return {
      queries: this.uniqueTmdbAirings().map((airing) =>
        this.tmdbService.tmdbShowQueryOptions(airing.show, language),
      ),
    };
  });

  private episodeTranslationOptions(
    airing: EpisodeAiring,
    language: string,
  ): EpisodeTranslationQueryOptions {
    return this.translationService.episodeTranslationQueryOptions(
      airing.show.ids.trakt,
      airing.episode.season,
      airing.episode.number,
      language,
    );
  }

  showInfos = computed<ShowInfo[][] | undefined>(() => {
    const pages = this.upcomingEpisodesQuery.data()?.pages;
    if (!pages) return undefined;
    const language = this.configService.config.s().language;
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
      page.map((airing) => {
        const info = this.toShowInfo(
          airing,
          this.translationService.getShowTranslation(airing.show),
          translationsByKey.get(translationKey(airing, language)),
          tmdbByKey.get(tmdbKey(airing, language)) ?? null,
        );
        return info;
      }),
    );
  });

  filteredEpisodePages = computed(() => {
    const episodePages = this.showInfos();
    if (!episodePages) return;

    const config = this.configService.config.s();

    return episodePages.map((showInfos) => {
      return showInfos.filter(
        (showInfo: ShowInfo) =>
          !this.isWatchlistItem(showInfo, config) && !this.isSpecial(showInfo, config),
      );
    });
  });

  hasVisibleEpisodes = computed(() =>
    (this.filteredEpisodePages() ?? []).some((page) => page.length > 0),
  );
  pageOffsets = computed(() => {
    const pages = this.filteredEpisodePages() ?? [];
    let offset = 0;
    return pages.map((page) => {
      const start = offset;
      offset += page.length;
      return start;
    });
  });

  hasNextPage = this.upcomingEpisodesQuery.hasNextPage;
  isFetchingNextPage = this.upcomingEpisodesQuery.isFetchingNextPage;

  private readonly isFetchingInitialPages = signal(false);

  private readonly hasShowWatchlistFilter = computed(() =>
    this.configService.config
      .s()
      .upcomingFilters.some(
        (upcomingFilter) =>
          upcomingFilter.category === FilterCategory.SHOW &&
          upcomingFilter.name === UpcomingFilter.WATCHLIST_ITEM &&
          upcomingFilter.value,
      ),
  );

  isWaitingForEpisodes = computed(
    () =>
      this.isFetchingInitialPages() ||
      (this.hasShowWatchlistFilter() &&
        ((this.queryPersistence?.isRestoring() ?? false) ||
          this.syncService.isSyncingTarget('watchlist'))),
  );

  nextButtonDisabled = computed(() => !this.hasNextPage() || this.isFetchingNextPage());
  nextButtonText = computed(() => {
    const pageLoadCount = this.upcomingEpisodesQuery.data()?.pageParams.length;
    const startDaysToAdd = (pageLoadCount ?? 1) * UPCOMING_DAYS;
    const startDate = format(addDays(new Date(), startDaysToAdd));

    if (this.isFetchingNextPage()) return `Loading... (${startDate})`;

    const endDaysToAdd = startDaysToAdd + UPCOMING_DAYS - 1;
    const endDate = format(addDays(new Date(), endDaysToAdd));
    return `Load more (${startDate} - ${endDate})`;
  });

  constructor() {
    this.fetchPages();
  }

  async fetchPages(): Promise<void> {
    const cachedPages = this.upcomingEpisodesQuery.data()?.pages.length ?? 0;
    const pagesToLoad = this.PAGES_TO_FETCH - cachedPages;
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

  private async warmPage(airings: EpisodeAiring[]): Promise<void> {
    if (airings.length === 0) return;

    const language = this.configService.config.s().language;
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
          ...this.tmdbService.tmdbShowQueryOptions(airing.show, language),
          staleTime: 'static',
        }),
      ),
    ]);
  }

  isSpecial(showInfo: ShowInfo, config: Config): boolean {
    const isSpecial = showInfo.nextEpisode?.season === 0;
    const isHidden = config.upcomingFilters.some((upcomingFilter) => {
      if (upcomingFilter.name !== UpcomingFilter.SPECIALS || !upcomingFilter.value) return false;
      return upcomingFilter.category === 'hide' ? isSpecial : !isSpecial;
    });
    return isHidden;
  }

  isWatchlistItem(showInfo: ShowInfo, config: Config): boolean {
    if (!showInfo.show) return true;
    const isWatchlistItem = this.listService.isWatchlistItem(showInfo.show);
    const isHidden = config.upcomingFilters.some((upcomingFilter) => {
      if (upcomingFilter.name !== UpcomingFilter.WATCHLIST_ITEM || !upcomingFilter.value)
        return false;
      return upcomingFilter.category === 'hide' ? isWatchlistItem : !isWatchlistItem;
    });
    return isHidden;
  }

  toShowInfo(
    airing: EpisodeAiring,
    showTranslation: Translation | undefined,
    episodeTranslation: Translation | undefined,
    tmdbShow: TmdbShow | null,
  ): ShowInfo {
    return {
      show: translated(airing.show, showTranslation),
      nextEpisode: this.getEpisode(airing, episodeTranslation),
      tmdbShow,
    };
  }

  getEpisode(
    episodeAiring: EpisodeAiring,
    episodesTranslation: Translation | undefined,
  ): EpisodeFull {
    const episode: Partial<EpisodeFull> = translated(episodeAiring.episode, episodesTranslation);
    episode.first_aired = episodeAiring.first_aired;
    return episode as EpisodeFull;
  }
}

export const UPCOMING_DAYS = 33;

function uniqueTranslations(airings: EpisodeAiring[], language: string): EpisodeAiring[] {
  if (isDefaultLanguage(language)) return [];
  return dedupeByKey(airings, (airing) => translationKey(airing, language));
}

function uniqueTmdbShows(airings: EpisodeAiring[], language: string): EpisodeAiring[] {
  return dedupeByKey(
    airings.filter((airing) => airing.show.ids.tmdb != null),
    (airing) => tmdbKey(airing, language),
  );
}

function translationKey(airing: EpisodeAiring, language: string): string {
  return JSON.stringify(
    queryKeys.episodeTranslation(
      airing.show.ids.trakt,
      airing.episode.season,
      airing.episode.number,
      language,
    ),
  );
}

function tmdbKey(airing: EpisodeAiring, language: string): string {
  return JSON.stringify(queryKeys.tmdbShow(airing.show.ids.tmdb, language));
}

export function format(date: Date): string {
  return formatDate(date, 'dd-MM-yyyy', 'en-US');
}

export function formatForTraktApi(date: Date): string {
  return formatDate(date, 'yyyy-MM-dd', 'en-US');
}
