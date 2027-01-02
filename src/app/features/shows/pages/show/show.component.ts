import { Component, computed, effect, inject, input, OnDestroy, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { injectIsMutating, injectQuery } from '@tanstack/angular-query';
import { onError } from '@core/http/error';
import { getMutationShowId } from '@shared/mutations/mutation-scope';
import { noticeRefreshErrors } from '@core/query/query-error-notice';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { ExecuteService } from '@shared/mutations/execute.service';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { registerArtworkLightbox } from '@core/overlays/register-artwork-lightbox';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { mutationKeys } from '@core/query/query-keys';
import type { EpisodeLoadingState } from '@type/Episode';
import type { ShowInfo } from '@type/Show';
import type { Episode } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import { ListService } from '@core/data/lists/list.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { ShowProgressService } from '@core/data/show-progress/show-progress.service';
import { ShowService } from '@core/data/shows/show.service';
import { TranslationService } from '@core/data/translations/translation.service';
import {
  buildShowInfo,
  findShowWatched,
  matchingShowInfo,
  resolveIsNewShow,
  withReversedSeasons,
} from './show.helpers';
import { ShowMetadataService } from './show-metadata.service';
import { ShowNextEpisodeService } from './show-next-episode.service';
import { ShowCastComponent } from './ui/show-cast/show-cast.component';
import { ShowDetailsComponent } from './ui/show-details/show-details.component';
import { ShowHeaderComponent } from './ui/show-header/show-header.component';
import { ShowLinksComponent } from './ui/show-links/show-links.component';
import { ShowNextEpisodeComponent } from './ui/show-next-episode/show-next-episode.component';
import { ShowSeasonsComponent } from './ui/show-seasons/show-seasons.component';

@Component({
  selector: 't-show',
  imports: [
    SpinnerComponent,
    ErrorText,
    ShowHeaderComponent,
    ShowCastComponent,
    ShowDetailsComponent,
    ShowNextEpisodeComponent,
    ShowSeasonsComponent,
    ShowLinksComponent,
  ],
  templateUrl: './show.component.html',
  styleUrl: './show.component.scss',
  providers: [QueryErrorNoticeService, ShowMetadataService, ShowNextEpisodeService],
})
export default class ShowComponent implements OnDestroy {
  show = input<string>('');

  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly showApi = inject(ShowApiService);
  private readonly showProgressService = inject(ShowProgressService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly executeService = inject(ExecuteService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);
  private readonly title = inject(Title);
  private readonly listService = inject(ListService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly configService = inject(ConfigService);
  private readonly translationService = inject(TranslationService);
  private readonly metadata = inject(ShowMetadataService);
  private readonly nextEpisodeState = inject(ShowNextEpisodeService);

  private readonly showMutationsPending = injectIsMutating(() => ({
    mutationKey: mutationKeys.progress(),
    predicate: (mutation): boolean =>
      getMutationShowId(mutation.state.variables) === this.showData()?.ids.trakt,
  }));

  showQuery = injectQuery(() => ({
    ...this.showApi.showQueryOptions(this.show()),
    placeholderData: this.info()?.show,
  }));

  showProgressQuery = injectQuery(() => ({
    ...this.showApi.showProgressQueryOptions(this.showData()?.ids.trakt),
    enabled: this.showData()?.ids.trakt != null && this.authService.isLoggedIn(),
  }));

  seenFeedbackEpisodeId = signal<number | undefined>(undefined);

  isSeenLoading = computed(() => this.showMutationsPending() > 0);
  isError = computed(() => this.showQuery.isError());
  language = computed(() => this.configService.config.signal().language);

  info = computed<ShowInfo | undefined>(() => {
    const showSlug = this.show().trim();
    if (!showSlug) return undefined;
    return (
      matchingShowInfo(this.initialNavigationInfo, showSlug) ??
      matchingShowInfo(history.state?.showInfo as ShowInfo | undefined, showSlug)
    );
  });

  showData = computed(() => {
    const show = this.showQuery.data() ?? this.info()?.show;
    return show ? this.translationService.translateShow(show) : undefined;
  });

  isWatchlist = computed(() => {
    const show = this.showData();
    return show ? this.listService.isWatchlistItem(show) : false;
  });

  showWatched = computed(() => {
    const show = this.authService.isLoggedIn() ? this.showData() : undefined;
    return show
      ? findShowWatched(this.showService.showsWatched(), show, this.info()?.showWatched)
      : undefined;
  });

  showProgress = computed(() => {
    const show = this.authService.isLoggedIn() ? this.showData() : undefined;
    if (!show) return undefined;
    return withReversedSeasons(
      this.showProgressQuery.data() ??
        this.showProgressCache.getShowProgressOverview(show.ids.trakt) ??
        this.info()?.showProgress,
    );
  });

  progressView = computed(() => {
    const show = this.showData();
    return show ? this.showProgressService.progress(show)() : undefined;
  });

  isNewShow = computed<boolean | undefined>(() =>
    resolveIsNewShow(
      this.showData(),
      this.showProgress(),
      this.showWatched(),
      this.hasSyncedLibraryCache(),
      this.showProgressPending(),
    ),
  );

  isFavorite = computed(() => {
    const show = this.showData();
    return show ? this.showService.isFavorite(show) : false;
  });

  showInfo = computed(() =>
    buildShowInfo({
      show: this.showData(),
      tmdbShow: this.tmdbShow(),
      showWatched: this.showWatched(),
      showProgress: this.showProgress(),
      progressView: this.authService.isLoggedIn() ? this.progressView() : undefined,
      isFavorite: this.isFavorite(),
      isWatchlist: this.isWatchlist(),
    }),
  );

  private readonly isAuthenticatedOrRefreshing = computed(
    () => this.authService.isLoggedIn() || (this.authService.isRefreshing?.() ?? false),
  );
  private readonly showProgressPending = computed(
    () =>
      this.isAuthenticatedOrRefreshing() &&
      (this.showProgressQuery.isPending() || this.showProgressQuery.isLoading()),
  );
  private readonly hasSyncedLibraryCache = computed(
    () =>
      this.authService.isLoggedIn() &&
      this.showProgressCache.hasShowsProgressOverviewCache() &&
      this.showService.hasShowsWatchedCache(),
  );
  nextEpisodeLoadingState = computed<EpisodeLoadingState>(() => ({
    details: this.nextEpisodeState.nextEpisodeDetailsLoading(),
    still: this.nextEpisodeState.nextEpisodeStillLoading(),
    seen: this.isSeenLoading(),
  }));

  tmdbShow = this.metadata.tmdbShow;
  traktPersonSlugs = this.metadata.traktPersonSlugs;
  cast = this.metadata.cast;
  posterPath = this.metadata.posterPath;
  episodes = this.metadata.episodes;
  nextEpisode = this.nextEpisodeState.nextEpisode;
  nextEpisodeLoading = this.nextEpisodeState.nextEpisodeLoading;
  nextTraktEpisode = this.nextEpisodeState.nextTraktEpisode;
  tmdbSeason = this.nextEpisodeState.tmdbSeason;
  previousUrl = this.router.currentNavigation()?.previousNavigation?.finalUrl?.toString();
  private seenFeedbackTimer?: ReturnType<typeof setTimeout>;

  private readonly initialNavigationInfo = this.router.currentNavigation()?.extras.info as
    | ShowInfo
    | undefined;

  readonly refreshErrorNotice = effect(() => {
    if (!this.showData()) return;
    noticeRefreshErrors(
      this.queryErrorNotice,
      [this.showQuery.error(), this.metadata.tmdbShowQuery.error()],
      () => {
        if (this.showQuery.error()) void this.showQuery.refetch();
        if (this.metadata.tmdbShowQuery.error()) void this.metadata.tmdbShowQuery.refetch();
      },
    );
  });

  readonly cacheSeasonEpisodes = effect(() => {
    const show = this.showData();
    const episodes = this.episodes();
    if (!show || !episodes) return;
    for (const [seasonNumber, seasonEpisodes] of Object.entries(episodes)) {
      if (seasonEpisodes) {
        this.showProgressService.setSeasonEpisodes(show, Number(seasonNumber), seasonEpisodes);
      }
    }
  });

  readonly setTitleAndActiveShow = effect(() => {
    const show = this.showData();
    if (show) {
      this.title.setTitle(`${show.title} - Trakify`);
      this.showService.activeShow.set({ ...show });
    }
  });

  constructor() {
    this.metadata.connect({
      showData: this.showData,
      showProgress: this.showProgress,
      showWatched: this.showWatched,
      info: this.info,
      language: this.language,
    });
    this.nextEpisodeState.connect({
      showData: this.showData,
      showProgress: this.showProgress,
      showProgressPending: this.showProgressPending,
      hasSyncedLibraryCache: this.hasSyncedLibraryCache,
      isLoggedIn: this.isAuthenticatedOrRefreshing,
      tmdbShow: this.tmdbShow,
      showWatched: this.showWatched,
      info: this.info,
      isError: this.isError,
    });

    registerArtworkLightbox('poster');
  }

  ngOnDestroy(): void {
    this.showService.activeShow.set(undefined);
    clearTimeout(this.seenFeedbackTimer);
  }

  async addToHistory(episode: Episode, show: Show): Promise<void> {
    this.seenFeedbackEpisodeId.set(undefined);
    clearTimeout(this.seenFeedbackTimer);
    try {
      const succeeded = await this.executeService.addEpisode(episode, show);
      if (!succeeded) return;
      this.seenFeedbackEpisodeId.set(episode.ids.trakt);
      this.seenFeedbackTimer = setTimeout(() => this.seenFeedbackEpisodeId.set(undefined), 2200);
    } catch (error) {
      onError(error, this.snackBar);
    }
  }
}
