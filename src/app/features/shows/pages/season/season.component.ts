import { Component, computed, effect, inject, input, OnDestroy, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { injectQuery } from '@tanstack/angular-query';
import { ShowService } from '@core/data/shows/show.service';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { SeasonService } from '@core/data/episodes/season.service';
import { SeasonApiService } from '@core/data/episodes/season.api.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { ExecuteService } from '@shared/mutations/execute.service';
import { SeasonProgress } from '@type/trakt/episode';
import { AuthService } from '@core/auth/auth.service';
import { QueryErrorNoticeService } from '@core/query/query-error-notice.service';
import { SpinnerComponent } from '@shared/ui/spinner/spinner.component';
import { ErrorText } from '@shared/ui/error-text/error-text.component';
import { SeasonHeaderComponent } from './ui/season-header/season-header.component';
import { SeasonEpisodesComponent } from './ui/season-episodes/season-episodes.component';
import { seasonTitle } from '../../helpers/season-title';
import { buildShowBreadcrumbParts } from '../../helpers/breadcrumb';
import { BreadcrumbPart } from '@type/Breadcrumb';
import { ShowProgressService } from '@core/data/show-progress/show-progress.service';
import { noticeRefreshErrors } from '@core/query/query-error-notice';

@Component({
  selector: 't-season',
  imports: [SpinnerComponent, ErrorText, SeasonHeaderComponent, SeasonEpisodesComponent],
  templateUrl: './season.component.html',
  styleUrl: './season.component.scss',
  providers: [QueryErrorNoticeService],
})
export default class SeasonComponent implements OnDestroy {
  show = input<string>('');
  season = input<string>('');

  private readonly showService = inject(ShowService);
  private readonly showApi = inject(ShowApiService);
  private readonly seasonService = inject(SeasonService);
  private readonly seasonApi = inject(SeasonApiService);
  private readonly showProgressService = inject(ShowProgressService);
  private readonly translationService = inject(TranslationService);
  private readonly executeService = inject(ExecuteService);
  private readonly title = inject(Title);
  private readonly authService = inject(AuthService);
  private readonly queryErrorNotice = inject(QueryErrorNoticeService);

  showQuery = injectQuery(() => this.showApi.showQueryOptions(this.show()));

  showProgressQuery = injectQuery(() =>
    this.showApi.showProgressQueryOptions(this.showQuery.data()?.ids.trakt),
  );

  seasonsQuery = injectQuery(() => this.seasonApi.seasonsQueryOptions(this.showQuery.data()));

  seasonEpisodesQuery = injectQuery(() =>
    this.seasonApi.seasonEpisodesQueryOptions(this.showQuery.data(), parseInt(this.season())),
  );

  breadcrumbParts = signal<BreadcrumbPart[]>([]);

  showData = computed(() => {
    const show = this.showQuery.data();
    return show ? this.translationService.translateShow(show) : undefined;
  });

  seasonProgress = computed<SeasonProgress | undefined>(() => {
    return this.showProgressQuery
      .data()
      ?.seasons?.find((s) => s.number === parseInt(this.season()));
  });

  progressView = computed(() => {
    const show = this.showData();
    return show ? this.showProgressService.progress(show)() : undefined;
  });

  readonly refreshErrorNotice = effect(() => {
    noticeRefreshErrors(
      this.queryErrorNotice,
      [
        this.showData() ? this.showQuery.error() : null,
        this.seasonEpisodesQuery.data() ? this.seasonEpisodesQuery.error() : null,
      ],
      () => {
        void this.showQuery.refetch();
        void this.seasonEpisodesQuery.refetch();
      },
    );
  });

  readonly cacheSeasonEpisodes = effect(() => {
    const show = this.showQuery.data();
    const episodes = this.seasonEpisodesQuery.data();
    const seasonNumber = Number(this.season());
    if (!show || !episodes || !Number.isInteger(seasonNumber)) return;
    this.showProgressService.setSeasonEpisodes(show, seasonNumber, episodes);
  });

  readonly setActiveShow = effect(() => {
    const show = this.showData();
    if (show) {
      this.showService.activeShow.set({ ...show });
    }
  });

  readonly setTitle = effect(async () => {
    const showData = this.showData();
    if (!showData) return;

    this.title.setTitle(
      `${seasonTitle(this.season(), this.seasonProgress()?.title)}
        - ${showData.title}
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
      ),
    );
  });

  readonly setActiveSeason = effect(() => {
    const seasons = this.seasonsQuery.data();
    const seasonProgress = this.seasonProgress();
    if (!seasonProgress || !seasons) return;
    const season = seasons.find((s) => s.number === seasonProgress.number);
    this.seasonService.activeSeason.set(season ? { ...season } : season);
  });

  ngOnDestroy(): void {
    this.showService.activeShow.set(undefined);
    this.seasonService.activeSeason.set(undefined);
  }
}
