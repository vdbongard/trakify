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
import { mutationKeys, queryKeys } from '@shared/query-keys';
import { TmdbService } from '../../data/tmdb.service';
import { ShowService } from '../../data/show.service';
import { EpisodeService } from '../../data/episode.service';
import { TranslationService } from '../../data/translation.service';
import { ExecuteService } from '@services/execute.service';
import { SeasonService } from '../../data/season.service';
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
import { type ArtworkLightbox, createArtworkLightbox } from '@helper/artworkLightbox';
import { EpisodeFull, EpisodeProgress, SeasonProgress } from '@type/Trakt';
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
  tmdbService = inject(TmdbService);
  showService = inject(ShowService);
  episodeService = inject(EpisodeService);
  translationService = inject(TranslationService);
  executeService = inject(ExecuteService);
  seasonService = inject(SeasonService);
  title = inject(Title);
  authService = inject(AuthService);
  queryErrorNotice = inject(QueryErrorNoticeService);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  show = input<string>('');
  season = input<string>('');
  episode = input<string>('');

  constructor() {
    afterNextRender(() => {
      this.lightbox = createArtworkLightbox(this.host.nativeElement, 'still');
    });
  }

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

  private readonly episodeMutationsPending = injectIsMutating(() => ({
    mutationKey: mutationKeys.progress(),
    predicate: (mutation): boolean =>
      getMutationShowId(mutation.state.variables) === this.untranslatedShow()?.ids.trakt,
  }));
  isSeenLoading = computed(() => this.episodeMutationsPending() > 0);
  breadcrumbParts = signal<BreadcrumbPart[]>([]);
  lightbox?: ArtworkLightbox;

  showQuery = injectQuery(() => ({
    ...this.showService.showQueryOptions(this.show()),
    placeholderData: this.episodeInfo()?.show,
  }));

  private untranslatedShow = computed(() => this.showQuery.data() ?? this.episodeInfo()?.show);

  showData = computed(() => {
    const show = this.untranslatedShow();
    return show ? this.translationService.translateShow(show) : undefined;
  });

  showProgressQuery = injectQuery(() =>
    this.showService.showProgressQueryOptions(this.untranslatedShow()?.ids.trakt),
  );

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

  seasonEpisodesQuery = injectQuery(() => ({
    queryKey: queryKeys.seasonEpisodes(this.untranslatedShow()?.ids.trakt, parseInt(this.season())),
    queryFn: (): Promise<EpisodeFull[]> =>
      this.seasonService.getSeasonEpisodes<EpisodeFull>(
        this.untranslatedShow()!,
        parseInt(this.season()),
      ),
    enabled: !!this.untranslatedShow(),
  }));

  seasonEpisode = computed(() =>
    this.seasonEpisodesQuery
      .data()
      ?.find(
        (episode) =>
          episode.season === parseInt(this.season()) && episode.number === parseInt(this.episode()),
      ),
  );

  episodeQuery = injectQuery(() => {
    const show = this.untranslatedShow();
    const season = parseInt(this.season());
    const episode = parseInt(this.episode());
    const options = this.episodeService.episodeQueryOptions(show?.ids.trakt, season, episode);
    return {
      ...options,
      enabled: options.enabled && !!show,
    };
  });

  episodeData = computed(() =>
    this.episodeService.translateEpisode(this.untranslatedShow(), this.episodeQuery.data()),
  );

  episodeForHeader = computed(() => this.episodeData() ?? this.seasonEpisode());

  tmdbEpisodeQuery = injectQuery(() => {
    const show = this.untranslatedShow();
    const season = parseInt(this.season());
    const episode = parseInt(this.episode());
    const options = this.tmdbService.tmdbEpisodeQueryOptions(show?.ids.tmdb, season, episode);
    return {
      ...options,
      enabled: options.enabled && !!show,
    };
  });

  tmdbEpisode = computed(() =>
    this.tmdbService.translateTmdbEpisode(
      this.untranslatedShow(),
      parseInt(this.season()),
      parseInt(this.episode()),
      this.tmdbEpisodeQuery.data(),
    ),
  );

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

  ngOnDestroy(): void {
    this.lightbox?.destroy();
    this.showService.activeShow.set(undefined);
  }
}
