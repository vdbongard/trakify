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
import { injectIsMutating, injectQuery } from '@tanstack/angular-query';
import { mutationKeys } from '@shared/query-keys';
import { TmdbService } from '../../data/tmdb.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { ShowService } from '../../data/show.service';
import { ShowApiService } from '../../data/show.api.service';
import { EpisodeService } from '../../data/episode.service';
import { EpisodeApiService } from '../../data/episode.api.service';
import { TranslationService } from '../../data/translation.service';
import { ExecuteService } from '@services/execute.service';
import { SeasonApiService } from '../../data/season.api.service';
import { getMutationShowId } from '@helper/mutationScope';
import { BreadcrumbPart } from '@type/Breadcrumb';
import { AuthService } from '@services/auth.service';
import { QueryErrorNoticeService } from '@services/query-error-notice.service';
import { SpinnerComponent } from '@shared/components/spinner/spinner.component';
import { ErrorText } from '@shared/components/error-text/error-text.component';
import { noticeRefreshErrors } from '@helper/queryErrorNotice';
import { EpisodeHeaderComponent } from './ui/episode-header/episode-header.component';
import { BaseEpisodeComponent } from '@shared/components/episode/base-episode.component';
import { seasonTitle } from '@helper/seasonTitle';
import { episodeTitle } from '@helper/episodeTitle';
import type { ArtworkLightbox } from '@helper/artworkLightbox';
import { createLazyArtworkLightbox } from '@helper/lazyArtworkLightbox';
import { EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import { EpisodeInfo } from '@type/Episode';
import { EPISODE_STILL_TRANSITION_NAME } from '@constants';
import { EpisodeStillComponent } from '@shared/components/episode-still/episode-still.component';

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

  tmdbService = inject(TmdbService);
  tmdbApi = inject(TmdbApiService);
  showService = inject(ShowService);
  showApi = inject(ShowApiService);
  episodeService = inject(EpisodeService);
  episodeApi = inject(EpisodeApiService);
  translationService = inject(TranslationService);
  executeService = inject(ExecuteService);
  seasonApi = inject(SeasonApiService);
  title = inject(Title);
  authService = inject(AuthService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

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

  lightbox?: ArtworkLightbox;

  private readonly refreshErrorNotice = effect(() => {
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

    this.breadcrumbParts.set([
      {
        name: showData.title,
        link: `/shows/s/${this.show()}`,
      },
      {
        name: seasonTitle(this.season(), this.seasonProgress()?.title),
        link: `/shows/s/${this.show()}/season/${this.season()}`,
      },
      {
        name: `Episode ${this.episode()}`,
        link: `/shows/s/${this.show()}/season/${this.season()}/episode/${this.episode()}`,
      },
    ]);
  });

  constructor() {
    afterNextRender(() => {
      this.lightbox = createLazyArtworkLightbox(this.host.nativeElement, 'still');
    });
  }

  ngOnDestroy(): void {
    this.lightbox?.destroy();
    this.showService.activeShow.set(undefined);
  }
}
