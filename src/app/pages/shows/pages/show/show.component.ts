import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatSnackBar } from '@angular/material/snack-bar';
import { map } from 'rxjs';
import { injectIsMutating, injectQuery, keepPreviousData } from '@tanstack/angular-query';
import { mutationKeys } from '@shared/query-keys';
import { ConfigService } from '@services/config.service';
import { TmdbService } from '../../data/tmdb.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { ShowService } from '../../data/show.service';
import { ShowProgressCacheService } from '../../data/show-progress-cache.service';
import { ShowApiService } from '../../data/show.api.service';
import { TranslationService } from '../../data/translation.service';
import { EpisodeService } from '../../data/episode.service';
import { EpisodeApiService } from '../../data/episode.api.service';
import { ShowProgressService } from '../../data/show-progress.service';
import { onError } from '@helper/error';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { ExecuteService } from '@services/execute.service';
import { SM } from '@constants';
import { getMutationShowId } from '@helper/mutationScope';
import { Episode } from '@type/trakt/episode';
import { ShowProgress } from '@type/trakt/progress';
import { Show } from '@type/trakt/show';
import { ListService } from '../../../lists/data/list.service';
import { AuthService } from '@services/auth.service';
import { DialogService } from '@services/dialog.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { ShowHeaderComponent } from './ui/show-header/show-header.component';
import { ShowCastComponent } from './ui/show-cast/show-cast.component';
import { ShowDetailsComponent } from './ui/show-details/show-details.component';
import { ShowNextEpisodeComponent } from './ui/show-next-episode/show-next-episode.component';
import { ShowSeasonsComponent } from './ui/show-seasons/show-seasons.component';
import { ShowLinksComponent } from './ui/show-links/show-links.component';
import { TmdbSeason } from '@type/tmdb/episode';
import { TmdbShow } from '@type/tmdb/show';
import { toSignal } from '@angular/core/rxjs-interop';
import { isShowEnded } from '@helper/isShowEnded';
import { getShowPosterPath } from '@helper/getShowPosterPath';
import { type ArtworkLightbox, createArtworkLightbox } from '@helper/artworkLightbox';
import { ShowInfo } from '@type/Show';
import { NextEpisode } from '@type/Episode';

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
  providers: [QueryErrorNoticeService],
})
export default class ShowComponent implements OnDestroy {
  show = input<string>('');

  showService = inject(ShowService);
  showProgressCache = inject(ShowProgressCacheService);
  showApi = inject(ShowApiService);
  tmdbService = inject(TmdbService);
  tmdbApi = inject(TmdbApiService);
  episodeService = inject(EpisodeService);
  episodeApi = inject(EpisodeApiService);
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
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly showMutationsPending = injectIsMutating(() => ({
    mutationKey: mutationKeys.progress(),
    predicate: (mutation): boolean =>
      getMutationShowId(mutation.state.variables) === this.showData()?.ids.trakt,
  }));

  showQuery = injectQuery(() => ({
    ...this.showApi.showQueryOptions(this.show()),
    placeholderData: this.info()?.show,
  }));

  showPeopleQuery = injectQuery(() =>
    this.showApi.showPeopleQueryOptions(this.showData()?.ids.trakt),
  );

  showProgressQuery = injectQuery(() =>
    this.showApi.showProgressQueryOptions(this.showData()?.ids.trakt),
  );

  tmdbShowQuery = injectQuery(() =>
    this.tmdbApi.tmdbShowDetailQueryOptions(this.showData(), this.language()),
  );

  nextEpisodeQuery = injectQuery(() => {
    const show = this.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.episodeApi.episodeQueryOptions(
      show?.ids.trakt,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgress() && !!numbers,
    };
  });

  tmdbEpisodeQuery = injectQuery(() => {
    const show = this.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbEpisodeQueryOptions(
      show?.ids.tmdb,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgress() && !!numbers,
    };
  });

  tmdbSeasonQuery = injectQuery(() => {
    const show = this.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbSeasonQueryOptions(show?.ids.tmdb, numbers?.season);
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgress() && !!numbers,
    };
  });

  episodesQuery = injectQuery(() =>
    this.episodeApi.showEpisodesQueryOptions(this.tmdbShow(), this.showData()),
  );

  seenFeedbackEpisodeId = signal<number | undefined>(undefined);

  isSmall = toSignal(
    this.observer.observe([`(max-width: ${SM})`]).pipe(map((breakpoint) => breakpoint.matches)),
  );

  isSeenLoading = computed(() => this.showMutationsPending() > 0);

  info = computed<ShowInfo | undefined>(() => {
    const showSlug = this.show().trim();
    if (!showSlug) return undefined;
    return (
      this.matchingShowInfo(this.initialNavigationInfo, showSlug) ??
      this.matchingShowInfo(history.state?.showInfo as ShowInfo | undefined, showSlug)
    );
  });

  isError = computed(() => this.showQuery.isError());

  showData = computed(() => {
    const show = this.showQuery.data() ?? this.info()?.show;
    return show ? this.translationService.translateShow(show) : undefined;
  });

  traktPersonSlugs = computed(() =>
    Object.fromEntries(
      (this.showPeopleQuery.data()?.cast ?? []).flatMap(({ person }) =>
        person.ids.tmdb != null ? [[person.ids.tmdb, person.ids.slug]] : [],
      ),
    ),
  );

  isWatchlist = computed(() => {
    const show = this.showData();
    if (!show) return false;
    return this.listService.isWatchlistItem(show);
  });

  showWatched = computed(() => {
    const show = this.showData();
    if (!show) return undefined;
    return (
      this.showService
        .showsWatched()
        .find((showWatched) => showWatched.show.ids.trakt === show.ids.trakt) ??
      this.info()?.showWatched
    );
  });

  showProgress = computed(() => {
    const show = this.showData();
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

    const isLoading = this.showProgressQuery.isPending() || this.showProgressQuery.isLoading();
    return isLoading ? undefined : true;
  });

  language = computed(() => this.configService.config.signal().language);

  private readonly tmdbShowSummary = linkedSignal<
    { showId: number | null | undefined; language: string; summary: TmdbShow | undefined },
    TmdbShow | undefined
  >({
    source: () => {
      const showId = this.showData()?.ids.tmdb;
      const language = this.language();
      return {
        showId,
        language,
        summary:
          this.tmdbService.getCachedTmdbShow(showId, language) ??
          this.info()?.tmdbShow ??
          undefined,
      };
    },
    computation: (current, previous) => {
      if (current.summary) return current.summary;
      if (
        previous &&
        previous.source.showId === current.showId &&
        previous.source.language === current.language
      ) {
        return previous.value;
      }
      return undefined;
    },
  });

  tmdbShow = computed(() => {
    const summary = this.tmdbShowSummary();
    if (!summary) return;
    const detail = this.tmdbShowQuery.data();
    let tmdbShow: TmdbShow = detail ? { ...summary, ...detail } : summary;

    if (this.showProgress()) {
      tmdbShow = { ...tmdbShow, seasons: [...tmdbShow.seasons].reverse() };
    }

    const showWithSpecialsSeasonAtEnd: TmdbShow = { ...tmdbShow, seasons: [...tmdbShow.seasons] };
    const season0Index = showWithSpecialsSeasonAtEnd.seasons.findIndex(
      (season) => season.season_number === 0,
    );
    if (season0Index >= 0) {
      showWithSpecialsSeasonAtEnd.seasons.push(
        showWithSpecialsSeasonAtEnd.seasons.splice(season0Index, 1)[0],
      );
    }
    return showWithSpecialsSeasonAtEnd;
  });

  cast = computed(() => this.tmdbShow()?.aggregate_credits?.cast);

  posterPath = computed<string | undefined>(() => {
    if (!this.showWatched()) return this.tmdbShow()?.poster_path ?? undefined;
    return getShowPosterPath(
      this.tmdbShow(),
      this.showProgress()?.next_episode?.season,
      this.info()?.tmdbSeason,
    );
  });

  isFavorite = computed(() => {
    const show = this.showData();
    return show ? this.showService.isFavorite(show) : false;
  });

  private nextSeasonNumber = computed(() => {
    const showProgress = this.showProgress();

    if (showProgress && showProgress.next_episode != null) {
      if (showProgress.next_episode.season === 0) return null;
      return showProgress.next_episode.season;
    }

    if (showProgress?.next_episode === null) return null;

    const tmdbShow = this.tmdbShow();
    const isEnded = tmdbShow && isShowEnded(tmdbShow);
    const showWatched = this.showWatched();
    if (isEnded && showWatched) {
      return null;
    }

    return 1;
  });

  private nextEpisodeNumber = computed(() => {
    const showProgress = this.showProgress();

    if (showProgress && showProgress.next_episode != null) {
      if (showProgress.next_episode.season === 0) return null;
      return showProgress.next_episode.number;
    }

    if (showProgress?.next_episode === null) return null;

    const tmdbShow = this.tmdbShow();
    const isEnded = tmdbShow && isShowEnded(tmdbShow);
    const showWatched = this.showWatched();
    if (isEnded && showWatched) {
      return null;
    }

    return 1;
  });

  private nextEpisodeNumbers = computed(() => {
    if (this.showProgress()?.next_episode === undefined) return undefined;

    const season = this.nextSeasonNumber();
    const episode = this.nextEpisodeNumber();
    if (season === null || episode === null) return undefined;
    return { season, episode };
  });

  nextEpisode = computed<NextEpisode | undefined>(() => {
    const show = this.showData();
    if (!show) return;

    const seasonNumber = this.nextSeasonNumber();
    const episodeNumber = this.nextEpisodeNumber();

    if (seasonNumber == null || episodeNumber == null) {
      return [null, null, null];
    }

    const episode =
      this.episodeService.translateEpisode(show, this.nextEpisodeQuery.data()) ?? null;
    const tmdbEpisodeData =
      this.tmdbService.translateTmdbEpisode(
        show,
        seasonNumber,
        episodeNumber,
        this.tmdbEpisodeQuery.data(),
      ) ?? null;
    const showProgress = this.showProgress();
    const episodeProgress =
      showProgress?.seasons
        .find((season) => season.number === seasonNumber)
        ?.episodes.find((episode) => episode.number === episodeNumber) ?? null;

    return [episode, tmdbEpisodeData, episodeProgress];
  });

  nextTraktEpisode = computed(() => this.nextEpisode()?.[0] ?? null);

  nextEpisodeLoading = computed(() => {
    if (this.isError()) return false;
    const show = this.showData();
    if (!show) return false;

    if (!this.showProgress()) {
      return this.showProgressQuery.isPending() || this.showProgressQuery.isLoading();
    }

    if (this.nextEpisodeQuery.isError()) return false;

    if (this.nextSeasonNumber() !== null && this.nextEpisodeNumber() !== null) {
      return this.nextEpisode()?.[0] == null;
    }

    return false;
  });

  tmdbSeason = computed<TmdbSeason | undefined>(
    () => this.tmdbSeasonQuery.data() ?? this.info()?.tmdbSeason ?? undefined,
  );

  episodes = computed(() => this.episodesQuery.data());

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
      [this.showQuery.error(), this.tmdbShowQuery.error()],
      () => {
        if (this.showQuery.error()) void this.showQuery.refetch();
        if (this.tmdbShowQuery.error()) void this.tmdbShowQuery.refetch();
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
    afterNextRender(() => {
      this.lightbox = createArtworkLightbox(this.host.nativeElement, 'poster');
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

  private matchingShowInfo(
    candidate: ShowInfo | undefined,
    showSlug: string,
  ): ShowInfo | undefined {
    if (!candidate?.show) return undefined;
    return candidate.show.ids.slug === showSlug || String(candidate.show.ids.trakt) === showSlug
      ? candidate
      : undefined;
  }
}
