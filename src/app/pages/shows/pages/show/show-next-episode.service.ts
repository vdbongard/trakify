import { computed, inject, Injectable, type Signal } from '@angular/core';
import { injectQuery, keepPreviousData } from '@tanstack/angular-query';
import type { NextEpisode } from '@type/Episode';
import type { ShowInfo } from '@type/Show';
import type { TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show, ShowWatched } from '@type/trakt/show';
import { EpisodeApiService } from '../../data/episode.api.service';
import { EpisodeService } from '../../data/episode.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TmdbService } from '../../data/tmdb.service';
import { findEpisodeProgress, resolveNextEpisodeCoordinates } from './show.helpers';

@Injectable()
export class ShowNextEpisodeService {
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly episodeService = inject(EpisodeService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly tmdbService = inject(TmdbService);

  readonly nextEpisodeQuery = injectQuery(() => {
    const show = this.showDataSource?.();
    const numbers = this.nextEpisodeNumbers();
    const options = this.episodeApi.episodeQueryOptions(
      show?.ids.trakt,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgressSource?.() && !!numbers,
    };
  });

  readonly tmdbEpisodeQuery = injectQuery(() => {
    const show = this.showDataSource?.();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbEpisodeQueryOptions(
      show?.ids.tmdb,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgressSource?.() && !!numbers,
    };
  });

  readonly tmdbSeasonQuery = injectQuery(() => {
    const show = this.showDataSource?.();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbSeasonQueryOptions(show?.ids.tmdb, numbers?.season);
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!this.showProgressSource?.() && !!numbers,
    };
  });

  private readonly nextEpisodeCoordinates = computed(() =>
    resolveNextEpisodeCoordinates(
      this.showProgressSource?.(),
      this.tmdbShowSource?.(),
      this.showWatchedSource?.(),
    ),
  );

  private readonly nextEpisodeNumbers = computed(() => {
    if (this.showProgressSource?.()?.next_episode === undefined) return undefined;
    return this.nextEpisodeCoordinates() ?? undefined;
  });

  readonly nextEpisode = computed<NextEpisode | undefined>(() => {
    const show = this.showDataSource?.();
    if (!show) return undefined;

    const coordinates = this.nextEpisodeCoordinates();
    if (!coordinates) return [null, null, null];

    const episode =
      this.episodeService.translateEpisode(show, this.nextEpisodeQuery.data()) ?? null;
    const tmdbEpisodeData =
      this.tmdbService.translateTmdbEpisode(
        show,
        coordinates.season,
        coordinates.episode,
        this.tmdbEpisodeQuery.data(),
      ) ?? null;
    const episodeProgress = findEpisodeProgress(
      this.showProgressSource?.(),
      coordinates.season,
      coordinates.episode,
    );

    return [episode, tmdbEpisodeData, episodeProgress];
  });

  readonly nextTraktEpisode = computed(() => this.nextEpisode()?.[0] ?? null);

  readonly nextEpisodeLoading = computed(() => {
    if (this.isErrorSource?.()) return false;
    if (!this.showDataSource?.()) return false;

    if (!this.showProgressSource?.()) {
      return this.showProgressPendingSource?.() ?? false;
    }

    if (this.nextEpisodeQuery.isError()) return false;
    if (this.nextEpisodeCoordinates() !== null) {
      return this.nextEpisode()?.[0] == null;
    }

    return false;
  });

  readonly tmdbSeason = computed<TmdbSeason | undefined>(
    () => this.tmdbSeasonQuery.data() ?? this.infoSource?.()?.tmdbSeason ?? undefined,
  );

  private showDataSource?: Signal<Show | undefined>;
  private showProgressSource?: Signal<ShowProgress | undefined>;
  private showProgressPendingSource?: Signal<boolean>;
  private tmdbShowSource?: Signal<TmdbShow | undefined>;
  private showWatchedSource?: Signal<ShowWatched | undefined>;
  private infoSource?: Signal<ShowInfo | undefined>;
  private isErrorSource?: Signal<boolean>;

  connect(sources: {
    showData: Signal<Show | undefined>;
    showProgress: Signal<ShowProgress | undefined>;
    showProgressPending: Signal<boolean>;
    tmdbShow: Signal<TmdbShow | undefined>;
    showWatched: Signal<ShowWatched | undefined>;
    info: Signal<ShowInfo | undefined>;
    isError: Signal<boolean>;
  }): void {
    this.showDataSource = sources.showData;
    this.showProgressSource = sources.showProgress;
    this.showProgressPendingSource = sources.showProgressPending;
    this.tmdbShowSource = sources.tmdbShow;
    this.showWatchedSource = sources.showWatched;
    this.infoSource = sources.info;
    this.isErrorSource = sources.isError;
  }
}
