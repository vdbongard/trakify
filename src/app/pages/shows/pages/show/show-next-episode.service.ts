import { computed, inject, Injectable, signal } from '@angular/core';
import { injectQuery, keepPreviousData } from '@tanstack/angular-query';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import type { NextEpisode } from '@type/Episode';
import type { TmdbSeason } from '@type/tmdb/episode';
import type { EpisodeFull } from '@type/trakt/episode';
import { EpisodeApiService } from '../../data/episode.api.service';
import { EpisodeService } from '../../data/episode.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TmdbService } from '../../data/tmdb.service';
import {
  findEpisodeProgress,
  resolveNextEpisodeCoordinates,
  type ShowNextEpisodeSources,
} from './show.helpers';

@Injectable()
export class ShowNextEpisodeService {
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly episodeService = inject(EpisodeService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly tmdbService = inject(TmdbService);

  readonly nextEpisodeQuery = injectQuery(() => {
    const sources = this.sources();
    const show = sources?.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.episodeApi.episodeQueryOptions(
      show?.ids.trakt,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!numbers,
    };
  });

  readonly tmdbEpisodeQuery = injectQuery(() => {
    const sources = this.sources();
    const show = sources?.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbEpisodeQueryOptions(
      show?.ids.tmdb,
      numbers?.season,
      numbers?.episode,
    );
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!numbers,
    };
  });

  readonly tmdbSeasonQuery = injectQuery(() => {
    const sources = this.sources();
    const show = sources?.showData();
    const numbers = this.nextEpisodeNumbers();
    const options = this.tmdbApi.tmdbSeasonQueryOptions(show?.ids.tmdb, numbers?.season);
    return {
      ...options,
      placeholderData: keepPreviousData,
      enabled: Boolean(options.enabled) && !!show && !!numbers,
    };
  });

  private readonly sources = signal<ShowNextEpisodeSources | undefined>(undefined);

  private readonly isKnownUnstartedShow = computed(() => {
    const sources = this.sources();
    if (!sources) return false;
    return (
      sources.isLoggedIn() &&
      sources.hasSyncedProgressOverview() &&
      !sources.showProgress() &&
      !sources.showWatched() &&
      ((sources.tmdbShow()?.number_of_episodes ?? 0) > 0 || sources.info()?.nextEpisode != null)
    );
  });

  private readonly nextEpisodeCoordinates = computed(() => {
    const sources = this.sources();
    return resolveNextEpisodeCoordinates(
      sources?.showProgress(),
      sources?.tmdbShow(),
      sources?.showWatched(),
    );
  });

  private readonly nextEpisodeNumbers = computed(() => {
    const sources = this.sources();
    if (!sources) return undefined;
    if (sources.isLoggedIn()) {
      const showProgress = sources.showProgress();
      if (!showProgress) {
        if (!this.isKnownUnstartedShow()) return undefined;
      } else if (showProgress.next_episode === undefined) {
        return undefined;
      }
    }
    return this.nextEpisodeCoordinates() ?? undefined;
  });

  private readonly fallbackNextEpisode = computed<EpisodeFull | undefined>(() => {
    const sources = this.sources();
    const show = sources?.showData();
    const coordinates = this.nextEpisodeNumbers();
    if (!sources || !show || !coordinates) return undefined;

    const infoEpisode = sources.info()?.nextEpisode;
    if (
      infoEpisode &&
      infoEpisode.ids?.trakt !== SYNTHETIC_EPISODE_TRAKT_ID &&
      infoEpisode.season === coordinates.season &&
      infoEpisode.number === coordinates.episode
    ) {
      return this.episodeService.translateEpisode(show, infoEpisode);
    }

    const progressEpisode = sources.showProgress()?.next_episode;
    if (
      progressEpisode &&
      progressEpisode.ids?.trakt !== SYNTHETIC_EPISODE_TRAKT_ID &&
      progressEpisode.season === coordinates.season &&
      progressEpisode.number === coordinates.episode
    ) {
      return this.episodeService.translateEpisode(show, progressEpisode as EpisodeFull);
    }

    return undefined;
  });

  readonly nextEpisode = computed<NextEpisode | undefined>(() => {
    const sources = this.sources();
    const show = sources?.showData();
    if (!show) return undefined;

    const coordinates = this.nextEpisodeCoordinates();
    if (!coordinates) return [null, null, null];

    const queryData = this.nextEpisodeQuery.data();
    const episode =
      queryData !== undefined
        ? (this.episodeService.translateEpisode(show, queryData) ?? null)
        : (this.fallbackNextEpisode() ?? null);
    const tmdbEpisodeData =
      this.tmdbService.translateTmdbEpisode(
        show,
        coordinates.season,
        coordinates.episode,
        this.tmdbEpisodeQuery.data(),
      ) ?? null;
    const episodeProgress = findEpisodeProgress(
      sources?.showProgress(),
      coordinates.season,
      coordinates.episode,
    );

    return [episode, tmdbEpisodeData, episodeProgress];
  });

  readonly nextTraktEpisode = computed(() => this.nextEpisode()?.[0] ?? null);

  readonly nextEpisodeLoading = computed(() => {
    const sources = this.sources();
    if (sources?.isError()) return false;
    if (!sources?.showData()) return false;

    if (sources.isLoggedIn()) {
      const showProgress = sources.showProgress();
      if (!showProgress) {
        return !this.isKnownUnstartedShow() && sources.showProgressPending();
      }
      if (showProgress.next_episode === undefined) {
        return true;
      }
    }

    return false;
  });

  readonly nextEpisodeDetailsLoading = computed(
    () => this.nextEpisodeNumbers() != null && this.nextEpisodeQuery.isPending(),
  );

  readonly nextEpisodeStillLoading = computed(
    () =>
      this.nextEpisodeNumbers() != null &&
      this.sources()?.showData()?.ids.tmdb != null &&
      this.tmdbEpisodeQuery.isPending(),
  );

  readonly tmdbSeason = computed<TmdbSeason | undefined>(
    () => this.tmdbSeasonQuery.data() ?? this.sources()?.info()?.tmdbSeason ?? undefined,
  );

  connect(sources: ShowNextEpisodeSources): void {
    this.sources.set(sources);
  }
}
