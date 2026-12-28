import { computed, inject, Injectable, signal } from '@angular/core';
import { injectQuery } from '@tanstack/angular-query';
import { isShowEnded } from '@helper/isShowEnded';
import type { NextEpisode } from '@type/Episode';
import type { TmdbSeason } from '@type/tmdb/episode';
import type { EpisodeFull } from '@type/trakt/episode';
import { EpisodeApiService } from '../../data/episode.api.service';
import { EpisodeService } from '../../data/episode.service';
import { TmdbApiService } from '../../data/tmdb.api.service';
import { TmdbService } from '../../data/tmdb.service';
import {
  findEpisodeProgress,
  findMatchingFallbackEpisode,
  keepPreviousForShow,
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
      placeholderData: keepPreviousForShow(show?.ids.trakt),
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
      placeholderData: keepPreviousForShow(show?.ids.tmdb),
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
      placeholderData: keepPreviousForShow(show?.ids.tmdb),
      enabled: Boolean(options.enabled) && !!show && !!numbers,
    };
  });

  private readonly sources = signal<ShowNextEpisodeSources | undefined>(undefined);

  private readonly isKnownUnstartedShow = computed(() => {
    const sources = this.sources();
    if (!sources) return false;
    const tmdbShow = sources.tmdbShow();
    const infoNextEpisode = sources.info()?.nextEpisode;
    const hasAiredOrUpcomingEpisodes =
      (tmdbShow != null &&
        tmdbShow.number_of_episodes > 0 &&
        (!isShowEnded(tmdbShow) || Boolean(tmdbShow.first_air_date))) ||
      (infoNextEpisode != null && infoNextEpisode.season > 0);
    return (
      sources.isLoggedIn() &&
      sources.hasSyncedLibraryCache() &&
      !sources.showProgress() &&
      !sources.showWatched() &&
      hasAiredOrUpcomingEpisodes
    );
  });

  private readonly isProgressUnresolved = computed(() => {
    const sources = this.sources();
    if (!sources?.isLoggedIn()) return false;
    const showProgress = sources.showProgress();
    if (!showProgress) return !this.isKnownUnstartedShow();
    return showProgress.next_episode === undefined;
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
    if (!this.sources() || this.isProgressUnresolved()) return undefined;
    return this.nextEpisodeCoordinates() ?? undefined;
  });

  private readonly fallbackNextEpisode = computed<EpisodeFull | undefined>(() => {
    const sources = this.sources();
    const show = sources?.showData();
    const coordinates = this.nextEpisodeNumbers();
    if (!sources || !show || !coordinates) return undefined;

    const fallback = findMatchingFallbackEpisode(
      [sources.info()?.nextEpisode, sources.showProgress()?.next_episode],
      coordinates,
    );
    return fallback ? this.episodeService.translateEpisode(show, fallback) : undefined;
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
    if (sources?.isError() || !sources?.showData()) return false;
    if (!this.isProgressUnresolved()) return false;
    return sources.showProgress() ? true : sources.showProgressPending();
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
