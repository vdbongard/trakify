import { computed, inject, Injectable, signal } from '@angular/core';
import { injectQuery, keepPreviousData } from '@tanstack/angular-query';
import type { NextEpisode } from '@type/Episode';
import type { TmdbSeason } from '@type/tmdb/episode';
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
    if (sources.isLoggedIn() && sources.showProgress()?.next_episode === undefined) {
      return undefined;
    }
    return this.nextEpisodeCoordinates() ?? undefined;
  });

  readonly nextEpisode = computed<NextEpisode | undefined>(() => {
    const sources = this.sources();
    const show = sources?.showData();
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

    if (sources.isLoggedIn() && !sources.showProgress()) {
      return sources.showProgressPending();
    }

    if (this.nextEpisodeQuery.isError()) return false;
    if (this.nextEpisodeCoordinates() !== null) {
      return this.nextEpisode()?.[0] == null;
    }

    return false;
  });

  readonly tmdbSeason = computed<TmdbSeason | undefined>(
    () => this.tmdbSeasonQuery.data() ?? this.sources()?.info()?.tmdbSeason ?? undefined,
  );

  connect(sources: ShowNextEpisodeSources): void {
    this.sources.set(sources);
  }
}
