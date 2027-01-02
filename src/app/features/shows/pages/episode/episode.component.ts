import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { injectIsMutating, injectQuery } from '@tanstack/angular-query';
import { mutationKeys } from '@core/query/query-keys';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import { TmdbApiService } from '@core/data/tmdb/tmdb.api.service';
import { ShowService } from '@core/data/shows/show.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { EpisodeService } from '@core/data/episodes/episode.service';
import { EpisodeApiService } from '@core/data/episodes/episode.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { ExecuteService } from '@shared/mutations/execute.service';
import { SeasonApiService } from '@core/data/episodes/season.api.service';
import { getMutationShowId } from '@shared/mutations/mutation-scope';
import { BreadcrumbPart } from '@type/Breadcrumb';
import { AuthService } from '@core/auth/auth.service';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { registerArtworkLightbox } from '@core/overlays/register-artwork-lightbox';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { noticeRefreshErrors } from '@core/query/query-error-notice';
import { EpisodeHeaderComponent } from './ui/episode-header/episode-header.component';
import { BaseEpisodeComponent } from '../../ui/base-episode/base-episode.component';
import { seasonTitle } from '../../helpers/season-title';
import { buildShowBreadcrumbParts } from '../../helpers/breadcrumb';
import { episodeTitle } from '../../helpers/episode-title';
import { EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import type {
  EpisodeInfo,
  EpisodeLoadingState,
  EpisodeStillTransition,
  EpisodeView,
} from '@type/Episode';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import { EpisodeStillComponent } from '../../ui/episode-still/episode-still.component';

@Component({
  selector: 't-episode-page',
  imports: [
    SpinnerComponent,
    ErrorText,
    EpisodeHeaderComponent,
    BaseEpisodeComponent,
    EpisodeStillComponent,
  ],
  templateUrl: './episode.component.html',
  styleUrl: './episode.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class EpisodeComponent implements OnDestroy {
  show = input<string>('');
  season = input<string>('');
  episode = input<string>('');

  private readonly tmdbService = inject(TmdbService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly showService = inject(ShowService);
  private readonly showApi = inject(ShowApiService);
  private readonly episodeService = inject(EpisodeService);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly translationService = inject(TranslationService);
  private readonly executeService = inject(ExecuteService);
  private readonly seasonApi = inject(SeasonApiService);
  private readonly title = inject(Title);
  private readonly authService = inject(AuthService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);

  private readonly episodeMutationsPending = injectIsMutating(() => ({
    mutationKey: mutationKeys.progress(),
    predicate: (mutation): boolean =>
      getMutationShowId(mutation.state.variables) === this.untranslatedShow()?.ids.trakt,
  }));

  showQuery = injectQuery(() => ({
    ...this.showApi.showQueryOptions(this.show()),
    placeholderData: this.episodeInfo()?.show,
  }));

  showProgressQuery = injectQuery(() =>
    this.showApi.showProgressQueryOptions(this.untranslatedShow()?.ids.trakt),
  );

  seasonEpisodesQuery = injectQuery(() =>
    this.seasonApi.seasonEpisodesQueryOptions(this.untranslatedShow(), parseInt(this.season())),
  );

  episodeQuery = injectQuery(() => {
    const show = this.untranslatedShow();
    const season = parseInt(this.season());
    const episode = parseInt(this.episode());
    const options = this.episodeApi.episodeQueryOptions(show?.ids.trakt, season, episode);
    return {
      ...options,
      enabled: Boolean(options.enabled) && !!show,
    };
  });

  tmdbEpisodeQuery = injectQuery(() => {
    const show = this.untranslatedShow();
    const season = parseInt(this.season());
    const episode = parseInt(this.episode());
    const options = this.tmdbApi.tmdbEpisodeQueryOptions(show?.ids.tmdb, season, episode);
    return {
      ...options,
      enabled: Boolean(options.enabled) && !!show,
    };
  });

  breadcrumbParts = signal<BreadcrumbPart[]>([]);

  private episodeKey = computed(() => `${this.show()}/${this.season()}/${this.episode()}`);

  episodeInfo = linkedSignal<string, EpisodeInfo | undefined>({
    source: this.episodeKey,
    computation: () => history.state?.episodeInfo as EpisodeInfo | undefined,
  });

  isStillTransitionTarget = computed(
    () => this.episodeInfo()?.tmdbEpisode?.still_path !== undefined,
  );

  stillTransitionName = computed(() =>
    this.isStillTransitionTarget() ? EPISODE_STILL_TRANSITION_NAME : undefined,
  );

  episodeStillTransitionName = computed(() =>
    this.tmdbEpisodeQuery.data()?.still_path ? EPISODE_STILL_TRANSITION_NAME : undefined,
  );

  isSeenLoading = computed(() => this.episodeMutationsPending() > 0);
  isStillLoading = computed(
    () => this.untranslatedShow()?.ids.tmdb != null && this.tmdbEpisodeQuery.isPending(),
  );
  private untranslatedShow = computed(() => this.showQuery.data() ?? this.episodeInfo()?.show);

  showData = computed(() => {
    const show = this.untranslatedShow();
    return show ? this.translationService.translateShow(show) : undefined;
  });

  seasonProgress = computed<SeasonProgress | undefined>(() => {
    return this.showProgressQuery
      .data()
      ?.seasons?.find((season) => season.number === parseInt(this.season()));
  });

  episodeProgress = computed<EpisodeProgress | undefined>(() => {
    const episodeProgress = this.seasonProgress()?.episodes.find(
      (episode) => episode.number === parseInt(this.episode()),
    );
    return episodeProgress ? { ...episodeProgress } : undefined;
  });

  seasonEpisode = computed(() =>
    this.seasonEpisodesQuery
      .data()
      ?.find(
        (episode) =>
          episode.season === parseInt(this.season()) && episode.number === parseInt(this.episode()),
      ),
  );

  episodeData = computed(() =>
    this.episodeService.translateEpisode(this.untranslatedShow(), this.episodeQuery.data()),
  );

  episodeForHeader = computed(() => this.episodeData() ?? this.seasonEpisode());

  tmdbEpisode = computed(() =>
    this.tmdbService.translateTmdbEpisode(
      this.untranslatedShow(),
      parseInt(this.season()),
      parseInt(this.episode()),
      this.tmdbEpisodeQuery.data(),
    ),
  );

  pendingStillTransition = computed<EpisodeStillTransition>(() => ({
    name: this.stillTransitionName(),
    isTarget: this.isStillTransitionTarget(),
  }));

  episodeView = computed<EpisodeView>(() => ({
    show: this.showData(),
    episode: this.episodeData(),
    tmdbEpisode: this.tmdbEpisode(),
    episodeProgress: this.episodeProgress(),
  }));

  episodeLoading = computed<EpisodeLoadingState>(() => ({
    still: this.isStillLoading(),
    seen: this.isSeenLoading() || this.showProgressQuery.isPending(),
  }));

  episodeStillTransition = computed<EpisodeStillTransition>(() => ({
    name: this.episodeStillTransitionName(),
    isTarget: this.isStillTransitionTarget(),
  }));

  readonly refreshErrorNotice = effect(() => {
    const hasEpisode = this.episodeQuery.data() !== undefined;
    noticeRefreshErrors(
      this.queryErrorNotice,
      [
        this.showData() ? this.showQuery.error() : null,
        hasEpisode ? this.episodeQuery.error() : null,
        hasEpisode ? this.tmdbEpisodeQuery.error() : null,
      ],
      () => {
        if (this.showQuery.error()) void this.showQuery.refetch();
        if (this.episodeQuery.error()) void this.episodeQuery.refetch();
        if (this.tmdbEpisodeQuery.error()) void this.tmdbEpisodeQuery.refetch();
      },
    );
  });

  readonly setActiveShow = effect(() => {
    const showData = this.showData();
    if (showData) {
      this.showService.activeShow.set({ ...showData });
    }
  });

  readonly setTitle = effect(() => {
    const episode = this.episodeForHeader();
    const episodeProgress = this.episodeProgress();
    const tmdbEpisode = this.tmdbEpisode();
    const showData = this.showData();
    if (!showData) return;

    this.title.setTitle(
      `${episodeTitle(episode, episodeProgress?.number, tmdbEpisode)}
        - ${showData.title}
        - ${seasonTitle(this.season())}
        - Trakify`,
    );
  });

  readonly setBreadcrumb = effect(() => {
    const showData = this.showData();
    if (!showData) return;

    this.breadcrumbParts.set(
      buildShowBreadcrumbParts(
        showData.title,
        this.show(),
        this.season(),
        this.seasonProgress()?.title,
        this.episode(),
      ),
    );
  });

  constructor() {
    registerArtworkLightbox('still');
  }

  ngOnDestroy(): void {
    this.showService.activeShow.set(undefined);
  }
}
