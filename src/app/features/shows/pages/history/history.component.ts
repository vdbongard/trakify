import { afterNextRender, Component, computed, effect, inject, viewChildren } from '@angular/core';
import { injectInfiniteQuery, injectQueries } from '@tanstack/angular-query';
import { MatListModule } from '@angular/material/list';
import { MatRippleModule } from '@angular/material/core';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { Router, RouterLink } from '@angular/router';
import { HistoryApiService } from './history.api.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { TranslationApiService } from '@core/data/translations/translation.api.service';
import { isDefaultLanguage } from '@core/data/translations/translation.helpers';
import { ConfigService } from '@core/config/config.service';
import { ViewTransitionService } from '@core/transitions/view-transition.service';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { noticeRefreshErrors } from '@core/query/query-error-notice';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { InfiniteScrollComponent } from '@shared/ui/infinite-scroll/infinite-scroll.component';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { HistoryItemComponent } from './ui/history-item/history-item.component';
import { getShowSlug } from '@core/data/shows/get-show-slug';
import { playKey } from '@core/data/episodes/history-cache.helpers';
import { groupHistoryByDay, playForEpisodeUrl, uniqueShowsWithTmdb } from './history.helpers';
import { dedupeByKey } from '@core/utils/dedupe-by-key';
import type { HistoryPlay } from '@type/trakt/show';
import type { TmdbEpisode } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';

@Component({
  selector: 't-history',
  imports: [
    MatListModule,
    MatRippleModule,
    HideRippleOnScrollDirective,
    RouterLink,
    SpinnerComponent,
    InfiniteScrollComponent,
    ErrorText,
    HistoryItemComponent,
  ],
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class HistoryComponent {
  private readonly historyApi = inject(HistoryApiService);
  private readonly tmdbService = inject(TmdbService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly translationApi = inject(TranslationApiService);
  private readonly configService = inject(ConfigService);
  private readonly router = inject(Router);
  private readonly viewTransition = inject(ViewTransitionService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });

  private rows = viewChildren(HistoryItemComponent);

  playsQuery = injectInfiniteQuery(() => this.historyApi.playsQueryOptions());

  private showQueries = injectQueries(() => ({
    queries: this.uniqueShowsWithTmdb().map((show) => ({
      ...this.tmdbApi.tmdbShowQueryOptions(show, this.language()),
      retryOnMount: false,
    })),
  }));

  private episodeQueries = injectQueries(() => ({
    queries: this.uniqueEpisodesWithTmdb().map((play) => ({
      ...this.tmdbApi.tmdbEpisodeQueryOptions(
        play.show.ids.tmdb,
        play.episode.season,
        play.episode.number,
      ),
      retryOnMount: false,
    })),
  }));

  private showTranslationQueries = injectQueries(() => {
    const language = this.language();
    return {
      queries: isDefaultLanguage(language)
        ? []
        : this.uniqueShows().map((show) => ({
            ...this.translationApi.showTranslationQueryOptions(show.ids.trakt, language),
            refetchOnMount: false,
            retryOnMount: false,
          })),
    };
  });

  private episodeTranslationQueries = injectQueries(() => {
    const language = this.language();
    return {
      queries: isDefaultLanguage(language)
        ? []
        : this.uniqueEpisodes().map((play) => ({
            ...this.translationApi.episodeTranslationQueryOptions(
              play.show.ids.trakt,
              play.episode.season,
              play.episode.number,
              language,
            ),
            refetchOnMount: false,
            retryOnMount: false,
          })),
    };
  });

  plays = computed<HistoryPlay[]>(() => this.playsQuery.data()?.pages.flat() ?? []);
  groups = computed(() => groupHistoryByDay(this.plays()));

  private indexByPlayId = computed(
    () => new Map(this.plays().map((play, index) => [play.id, index])),
  );

  private uniqueShows = computed(() =>
    dedupeByKey(
      this.plays().map((play) => play.show),
      (show) => show.ids.trakt,
    ),
  );

  private uniqueShowsWithTmdb = computed(() => uniqueShowsWithTmdb(this.plays()));
  private uniqueEpisodes = computed(() => dedupeByKey(this.plays(), (play) => playKey(play)));

  private uniqueEpisodesWithTmdb = computed(() =>
    this.uniqueEpisodes().filter((play) => play.show.ids.tmdb != null),
  );

  private hasPendingPlayMetadata = computed(
    () =>
      this.episodeQueries().some((query) => this.isQueryLoadingWithoutData(query)) ||
      this.showTranslationQueries().some((query) => this.isQueryLoadingWithoutData(query)) ||
      this.episodeTranslationQueries().some((query) => this.isQueryLoadingWithoutData(query)),
  );

  isPending = computed(
    () =>
      (this.queryPersistence?.isRestoring() ?? false) ||
      this.playsQuery.isPending() ||
      this.hasPendingPlayMetadata(),
  );

  private tmdbShowsByTraktId = computed(() => {
    const results = this.showQueries();
    return new Map(
      this.uniqueShowsWithTmdb().map(
        (show, index) => [show.ids.trakt, results[index]?.data()] as const,
      ),
    );
  });

  private tmdbEpisodesByKey = computed(() => {
    const results = this.episodeQueries();
    return new Map<string, TmdbEpisode | null | undefined>(
      this.uniqueEpisodesWithTmdb().map((play, index) => {
        const query = results[index];
        if (!query || this.isQueryLoadingWithoutData(query)) {
          return [playKey(play), undefined] as const;
        }
        const episode = this.tmdbService.translateTmdbEpisode(
          play.show,
          play.episode.season,
          play.episode.number,
          query.data(),
        );
        return [playKey(play), episode ?? null] as const;
      }),
    );
  });

  private namedRow?: HistoryItemComponent;
  private previousUrl = this.router.currentNavigation()?.previousNavigation?.finalUrl?.toString();

  readonly refreshErrorNotice = effect(() => {
    if (!this.playsQuery.data()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.playsQuery.error()], () =>
      this.retryPlaysQuery(),
    );
  });

  constructor() {
    afterNextRender(() => this.nameRowReturnedFrom());
  }

  retryPlaysQuery(): void {
    if (this.playsQuery.isFetchNextPageError()) {
      void this.playsQuery.fetchNextPage();
    } else {
      void this.playsQuery.refetch();
    }
  }

  tmdbShowFor(play: HistoryPlay): TmdbShow | undefined {
    return this.tmdbShowsByTraktId().get(play.show.ids.trakt);
  }

  episodeLink(play: HistoryPlay): string {
    const { show, episode } = play;
    return `/shows/s/${getShowSlug(show)}/season/${episode.season}/episode/${episode.number}`;
  }

  prepareViewTransition(row: HistoryItemComponent): void {
    this.namedRow?.clearViewTransition();
    this.namedRow = row;
    row.prepareViewTransition();
  }

  playIndex(play: HistoryPlay): number | undefined {
    return this.indexByPlayId().get(play.id);
  }

  tmdbEpisodeFor(play: HistoryPlay): TmdbEpisode | null | undefined {
    if (play.show.ids.tmdb == null) return null;
    return this.tmdbEpisodesByKey().get(playKey(play));
  }

  async loadNextPage(): Promise<void> {
    await this.playsQuery.fetchNextPage().catch(() => undefined);
  }

  private isQueryLoadingWithoutData(query: {
    isPending: () => boolean;
    data: () => unknown;
    isFetching: () => boolean;
  }): boolean {
    return query.isPending() || (query.data() === undefined && query.isFetching());
  }

  private nameRowReturnedFrom(): void {
    const url = this.previousUrl;
    if (!url) return;

    const play = playForEpisodeUrl(this.plays(), url);
    const row = play && this.rows().find((row) => row.play().id === play.id);
    if (!row) return;

    this.prepareViewTransition(row);
    void this.viewTransition.whenFinished().then(() => {
      if (this.namedRow === row) this.namedRow.clearViewTransition();
    });
  }

  private language(): string {
    return this.configService.config.signal().language;
  }
}
