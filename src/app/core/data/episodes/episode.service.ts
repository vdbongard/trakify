import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { QueryClient } from '@tanstack/angular-query';
import { ShowProgressCacheService } from '@core/data/show-progress/show-progress-cache.service';
import { TranslationService } from '@core/data/translations/translation.service';
import { EpisodeApiService } from './episode.api.service';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { subscribeQueryPrefixVersions } from '@core/query/query-cache';
import { toEpisodeId } from '@core/data/shows/to-show-id';
import { translated, translatedOrUndefined } from '@core/data/translations/translation.helpers';
import { queryKeyPrefixes, queryKeys } from '@core/query/query-keys';
import type { PersistenceTier } from '@core/query/query-persistence';
import { isHttpNotFound } from '@core/query/query-retry';
import type { Episode, EpisodeFull, EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import type { AddToHistoryResponse, RemoveFromHistoryResponse } from '@type/TraktResponse';
import { EpisodeBatchQueue } from './episode-batch-queue';
import {
  collectCachedEpisodesIndex,
  removeOrphanedEpisodeQueries,
  setEpisodeQueryTier,
} from './episode-cache.helpers';

@Injectable({
  providedIn: 'root',
})
export class EpisodeService {
  private readonly translationService = inject(TranslationService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly queryClient = inject(QueryClient);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly cacheVersion = signal(0);

  private readonly cachedEpisodesIndex = computed(() => {
    this.cacheVersion();
    return collectCachedEpisodesIndex(this.queryClient);
  });

  episodes = computed<Record<string, EpisodeFull | undefined>>(() => {
    const cachedEpisodes = this.getCachedEpisodes();

    return Object.fromEntries(
      Object.entries(cachedEpisodes).map(([episodeId, episode]) => {
        if (!episode) return [episodeId, undefined];
        const showIdTrakt = Number(episodeId.split('-')[0]);
        const translation = Number.isNaN(showIdTrakt)
          ? undefined
          : this.translationService.getEpisodeTranslation(
              showIdTrakt,
              episode.season,
              episode.number,
            );
        return [episodeId, translatedOrUndefined(episode, translation)];
      }),
    );
  });

  private destroyed = false;

  private readonly episodeBatch = new EpisodeBatchQueue<AddToHistoryResponse>((episodes) => {
    const watchedAt = episodes[episodes.length - 1].watchedAt;
    if (!watchedAt) return throwError(() => new Error('watchedAt is undefined'));
    return this.episodeApi.addEpisodes(
      episodes.map((entry) => entry.episode),
      watchedAt,
    );
  });

  private readonly removeBatch = new EpisodeBatchQueue<RemoveFromHistoryResponse>((episodes) =>
    this.episodeApi.removeEpisodes(episodes.map((entry) => entry.episode)),
  );

  constructor() {
    subscribeQueryPrefixVersions(this.queryClient, this.destroyRef, {
      [queryKeyPrefixes.episodeDetails]: () => this.cacheVersion.update((version) => version + 1),
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    if (this.queryPersistence?.isRestoring()) {
      void this.queryPersistence.whenRestored().then(() => {
        if (!this.destroyed) {
          this.addMissingShowProgress();
        }
      });
    } else {
      this.addMissingShowProgress();
    }
  }

  async syncEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean; tier?: PersistenceTier },
  ): Promise<void> {
    try {
      await this.ensureRawEpisode(showIdTrakt, seasonNumber, episodeNumber, options);
    } catch (error) {
      if (isHttpNotFound(error)) return;
      throw error;
    }
  }

  addMissingShowProgress(): void {
    this.showProgressCache.reconcileAiredEntries(this.getCachedEpisodes());
  }

  addEpisode(
    episode: Episode,
    watchedAt = new Date(),
    options: { batch?: boolean } = {},
  ): Observable<AddToHistoryResponse> {
    if (!options.batch) {
      return this.episodeApi.addEpisodes([episode], watchedAt);
    }

    return this.episodeBatch.add({ episode, watchedAt });
  }

  removeEpisode(
    episode: Episode,
    options: { batch?: boolean } = {},
  ): Observable<RemoveFromHistoryResponse> {
    if (!options.batch) {
      return this.episodeApi.removeEpisodes([episode]);
    }

    return this.removeBatch.add({ episode });
  }

  async fetchEpisode(
    show: Show,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean },
  ): Promise<EpisodeFull | null> {
    try {
      const [episode, episodeTranslation] = await Promise.all([
        this.ensureRawEpisode(show.ids.trakt, seasonNumber, episodeNumber, {
          force: options?.force,
        }),
        this.translationService
          .ensureEpisodeTranslation(show, seasonNumber, episodeNumber, {
            force: options?.force,
          })
          .catch(() => undefined),
      ]);
      return translatedOrUndefined(episode, episodeTranslation) ?? null;
    } catch (error) {
      if (isHttpNotFound(error)) return null;
      throw error;
    }
  }

  translateEpisode(
    showOrId: Show | number | undefined,
    episode: EpisodeFull | null | undefined,
  ): EpisodeFull | undefined {
    if (!episode) return undefined;
    if (showOrId === undefined) return episode;
    return translated(
      episode,
      this.translationService.getEpisodeTranslation(showOrId, episode.season, episode.number),
    );
  }

  getCachedEpisodes(): Record<string, EpisodeFull | undefined> {
    return this.cachedEpisodesIndex().byId;
  }

  getCachedEpisodesForShow(showIdTrakt: number): ReadonlyMap<number, EpisodeFull[]> | undefined {
    return this.cachedEpisodesIndex().byShowAndSeason.get(showIdTrakt);
  }

  removeShowsEpisodes(show: Show | number): void {
    const showIdTrakt = typeof show === 'number' ? show : show.ids.trakt;
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodesByShowId(showIdTrakt),
    });
  }

  removeOrphanedEpisodes(
    activeShowIds: Iterable<number>,
    watchlistShowIds: Iterable<number>,
  ): void {
    removeOrphanedEpisodeQueries(this.queryClient, activeShowIds, watchlistShowIds);
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.episodeDetails() });
  }

  getEpisodeProgress(
    seasonProgress: SeasonProgress,
    episodeNumber: number,
  ): EpisodeProgress | undefined {
    return seasonProgress.episodes.find((episode) => episode.number === episodeNumber);
  }

  getEpisodeFromEpisodeFull(episode: EpisodeFull | null): Episode | null {
    if (!episode) return episode;
    return {
      ids: episode.ids,
      number: episode.number,
      season: episode.season,
      title: episode.title,
    };
  }

  toNextEpisode(
    showProgress: ShowProgress | undefined,
    showEpisodes: Record<string, EpisodeFull | undefined> | undefined,
    show: Show,
  ): EpisodeFull | undefined {
    if (!showProgress?.next_episode) return;

    const nextEpisode = showProgress.next_episode;
    const episodeId = toEpisodeId(show.ids.trakt, nextEpisode.season, nextEpisode.number);

    const storedEpisode = showEpisodes?.[episodeId];
    if (storedEpisode) return storedEpisode;

    const translation = this.translationService.getEpisodeTranslation(
      show,
      nextEpisode.season,
      nextEpisode.number,
    );
    const fallback = translated(nextEpisode, translation);
    return fallback as EpisodeFull;
  }

  private ensureRawEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean; tier?: PersistenceTier },
  ): Promise<EpisodeFull> {
    const queryOptions = this.episodeApi.episodeQueryOptions(
      showIdTrakt,
      seasonNumber,
      episodeNumber,
      {
        tier: options?.tier,
        warmTranslation: false,
      },
    );
    if (queryOptions.meta?.['tier'] === 1) {
      const existing = this.queryClient.getQueryCache().find({ queryKey: queryOptions.queryKey });
      if (existing) {
        setEpisodeQueryTier(this.queryClient, existing, 1);
      }
    }

    return this.queryClient.query({
      ...queryOptions,
      staleTime: options?.force ? 0 : 'static',
    });
  }
}
