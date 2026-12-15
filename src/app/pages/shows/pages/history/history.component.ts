import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  viewChild,
  viewChildren,
} from '@angular/core';
import { injectInfiniteQuery, injectQueries } from '@tanstack/angular-query';
import { MatListModule } from '@angular/material/list';
import { MatRippleModule } from '@angular/material/core';
import { HideRippleOnScrollDirective } from '@shared/directives/hide-ripple-on-scroll.directive';
import { Router, RouterLink } from '@angular/router';
import { HistoryApiService } from '../../data/history.api.service';
import { TmdbService } from '../../data/tmdb.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TranslationApiService } from '../../data/translation.api.service';
import { isDefaultLanguage } from '@helper/translation';
import { ConfigService } from '@services/config.service';
import { ViewTransitionService } from '@services/view-transition.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { HistoryItemComponent } from './ui/history-item/history-item.component';
import { getShowSlug } from '@helper/getShowSlug';
import {
  groupHistoryByDay,
  playForEpisodeUrl,
  playKey,
  uniqueShowsWithTmdb,
} from '@helper/history';
import { dedupeByKey } from '@helper/dedupeByKey';
import type { HistoryPlay } from '@type/Trakt';
import type { TmdbEpisode, TmdbShow } from '@type/Tmdb';

@Component({
  selector: 't-history',
  imports: [
    MatListModule,
    MatRippleModule,
    HideRippleOnScrollDirective,
    RouterLink,
    SpinnerComponent,
    ErrorText,
    HistoryItemComponent,
  ],
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class HistoryComponent {
  historyApi = inject(HistoryApiService);
  tmdbService = inject(TmdbService);
  tmdbApi = inject(TmdbApiService);
  translationApi = inject(TranslationApiService);
  configService = inject(ConfigService);
  router = inject(Router);
  viewTransition = inject(ViewTransitionService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });

  pageSentinel = viewChild<ElementRef<HTMLElement>>('pageSentinel');

  playsQuery = injectInfiniteQuery(() => this.historyApi.playsQueryOptions());

  plays = computed<HistoryPlay[]>(() => this.playsQuery.data()?.pages.flat() ?? []);
  groups = computed(() => groupHistoryByDay(this.plays()));

  private readonly refreshErrorNotice = effect(() => {
    if (!this.playsQuery.data()) return;
    noticeRefreshErrors(this.queryErrorNotice, [this.playsQuery.error()], () =>
      this.retryPlaysQuery(),
    );
  });

  retryPlaysQuery(): void {
    if (this.playsQuery.isFetchNextPageError()) {
      void this.playsQuery.fetchNextPage();
    } else {
      void this.playsQuery.refetch();
    }
  }

  private indexByPlayId = computed(
    () => new Map(this.plays().map((play, index) => [play.id, index])),
  );

  private namedRow?: HistoryItemComponent;

  private rows = viewChildren(HistoryItemComponent);

  private previousUrl = this.router.currentNavigation()?.previousNavigation?.finalUrl?.toString();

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

  private showQueries = injectQueries(() => ({
    queries: this.uniqueShowsWithTmdb().map((show) =>
      this.tmdbApi.tmdbShowQueryOptions(show, this.language()),
    ),
  }));

  private episodeQueries = injectQueries(() => ({
    queries: this.uniqueEpisodesWithTmdb().map((play) => ({
      ...this.tmdbApi.tmdbEpisodeQueryOptions(
        play.show.ids.tmdb,
        play.episode.season,
        play.episode.number,
      ),
      refetchOnMount: false,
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
          })),
    };
  });

  private isQueryLoadingWithoutData(query: {
    isPending: () => boolean;
    data: () => unknown;
    isFetching: () => boolean;
  }): boolean {
    return query.isPending() || (query.data() === undefined && query.isFetching());
  }

  private hasPendingPlayMetadata = computed(
    () =>
      this.showQueries().some((query) => this.isQueryLoadingWithoutData(query)) ||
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
    return new Map(
      this.uniqueEpisodesWithTmdb().map(
        (play, index) =>
          [
            playKey(play),
            this.tmdbService.translateTmdbEpisode(
              play.show,
              play.episode.season,
              play.episode.number,
              results[index]?.data(),
            ),
          ] as const,
      ),
    );
  });

  readonly observePageSentinel = effect((onCleanup) => {
    const sentinel = this.pageSentinel()?.nativeElement;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void this.loadNextPage();
      },
      { rootMargin: '0px 0px 200px 0px' },
    );
    observer.observe(sentinel);
    onCleanup(() => observer.disconnect());
  });

  constructor() {
    afterNextRender(() => this.nameRowReturnedFrom());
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

  playIndex(play: HistoryPlay): number | undefined {
    return this.indexByPlayId().get(play.id);
  }

  tmdbEpisodeFor(play: HistoryPlay): TmdbEpisode | null | undefined {
    return this.tmdbEpisodesByKey().get(playKey(play));
  }

  async loadNextPage(): Promise<void> {
    if (!this.playsQuery.hasNextPage() || this.playsQuery.isFetchingNextPage()) return;

    await this.playsQuery.fetchNextPage().catch(() => undefined);
  }

  private language(): string {
    return this.configService.config.s().language;
  }
}
