import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatSnackBar } from '@angular/material/snack-bar';
import { map } from 'rxjs';
import { injectIsMutating, injectQuery } from '@tanstack/angular-query';
import { SM } from '@constants';
import type { ArtworkLightbox } from '@helper/artworkLightbox';
import { createLazyArtworkLightbox } from '@helper/lazyArtworkLightbox';
import { onError } from '@helper/error';
import { getMutationShowId } from '@helper/mutationScope';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { AuthService } from '@services/auth.service';
import { ConfigService } from '@services/config.service';
import { DialogService } from '@services/dialog.service';
import { ExecuteService } from '@services/execute.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { mutationKeys } from '@shared/query-keys';
import type { ShowInfo } from '@type/Show';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { ListService } from '../../../lists/data/list.service';
import { ShowApiService } from '../../data/show.api.service';
import { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import { ShowProgressService } from '../../data/show-progress.service';
import { ShowService } from '../../data/show.service';
import { TranslationService } from '../../data/translation.service';
import { matchingShowInfo } from './show.helpers';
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

  showService = inject(ShowService);
  showProgressCache = inject(ShowProgressCacheService);
  showApi = inject(ShowApiService);
  showProgressService = inject(ShowProgressService);
  snackBar = inject(MatSnackBar);
  executeService = inject(ExecuteService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  observer = inject(BreakpointObserver);
  title = inject(Title);
  listService = inject(ListService);
  authService = inject(AuthService);
  dialogService = inject(DialogService);
  router = inject(Router);
  configService = inject(ConfigService);
  translationService = inject(TranslationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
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

  isSmall = toSignal(
    this.observer.observe([`(max-width: ${SM})`]).pipe(map((breakpoint) => breakpoint.matches)),
  );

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
    if (!show) return undefined;
    return (
      this.showService
        .showsWatched()
        .find((showWatched) => showWatched.show.ids.trakt === show.ids.trakt) ??
      this.info()?.showWatched
    );
  });

  showProgress = computed(() => {
    const show = this.authService.isLoggedIn() ? this.showData() : undefined;
    if (!show) return undefined;
    const showProgress: ShowProgress | undefined =
      this.showProgressQuery.data() ??
      this.showProgressCache.getShowProgressOverview(show.ids.trakt) ??
      this.info()?.showProgress;
    if (!showProgress) return undefined;
    return { ...showProgress, seasons: [...(showProgress.seasons ?? [])].reverse() };
  });

  progressView = computed(() => {
    const show = this.showData();
    return show ? this.showProgressService.progress(show)() : undefined;
  });

  isNewShow = computed<boolean | undefined>(() => {
    const show = this.showData();
    if (!show) return undefined;
    const showProgress = this.showProgress();
    if (showProgress) return showProgress.completed === 0;
    return this.showProgressPending() ? undefined : true;
  });

  isFavorite = computed(() => {
    const show = this.showData();
    return show ? this.showService.isFavorite(show) : false;
  });

  private readonly isAuthenticatedOrRefreshing = computed(
    () => this.authService.isLoggedIn() || (this.authService.isRefreshing?.() ?? false),
  );

  private readonly showProgressPending = computed(
    () =>
      this.isAuthenticatedOrRefreshing() &&
      (this.showProgressQuery.isPending() || this.showProgressQuery.isLoading()),
  );

  tmdbShow = this.metadata.tmdbShow;
  traktPersonSlugs = this.metadata.traktPersonSlugs;
  cast = this.metadata.cast;
  posterPath = this.metadata.posterPath;
  episodes = this.metadata.episodes;
  nextEpisode = this.nextEpisodeState.nextEpisode;
  nextTraktEpisode = this.nextEpisodeState.nextTraktEpisode;
  nextEpisodeLoading = this.nextEpisodeState.nextEpisodeLoading;
  tmdbSeason = this.nextEpisodeState.tmdbSeason;
  back = history.state?.back;
  lightbox?: ArtworkLightbox;
  previousUrl = this.router.currentNavigation()?.previousNavigation?.finalUrl?.toString();
  private seenFeedbackTimer?: ReturnType<typeof setTimeout>;

  private readonly initialNavigationInfo = this.router.currentNavigation()?.extras.info as
    | ShowInfo
    | undefined;

  private readonly refreshErrorNotice = effect(() => {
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
      isLoggedIn: this.isAuthenticatedOrRefreshing,
      tmdbShow: this.tmdbShow,
      showWatched: this.showWatched,
      info: this.info,
      isError: this.isError,
    });

    afterNextRender(() => {
      this.lightbox = createLazyArtworkLightbox(this.host.nativeElement, 'poster');
    });
  }

  ngOnDestroy(): void {
    this.lightbox?.destroy();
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
