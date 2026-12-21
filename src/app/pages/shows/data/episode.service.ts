import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { type Query, QueryClient } from '@tanstack/angular-query';
import { ShowService } from './show.service';
import { TranslationService } from './translation.service';
import { EpisodeApiService } from './episode.api.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { toEpisodeId } from '@helper/toShowId';
import { translated, translatedOrUndefined } from '@helper/translation';
import { TIER_2_GC_TIME } from '@constants';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import type { PersistenceTier } from '@shared/query-persistence';
import { isHttpNotFound } from '@helper/queryRetry';
import type { Episode, EpisodeFull, EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import type { AddToHistoryResponse, RemoveFromHistoryResponse } from '@type/TraktResponse';
import { EpisodeBatchQueue } from './episode-batch-queue';

@Injectable({
  providedIn: 'root',
})
export class EpisodeService {
  showService = inject(ShowService);
  translationService = inject(TranslationService);
  private readonly queryClient = inject(QueryClient);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly cacheVersion = signal(0);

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
    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.query.queryKey[0] === queryKeyPrefixes.episodeDetails &&
        (event.type === 'updated' ||
          event.type === 'removed' ||
          (event.type === 'added' && event.query.state.data !== undefined))
      ) {
        this.cacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      unsubscribe();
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
    this.showService.reconcileAiredEntries(this.getCachedEpisodes());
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
    this.cacheVersion();
    const result: Record<string, EpisodeFull | undefined> = {};
    for (const query of this.queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.episodeDetails() })) {
      const [, showId, seasonNumber, episodeNumber] = query.queryKey;
      const episode = query.state.data as EpisodeFull | undefined;
      if (
        typeof showId === 'number' &&
        typeof seasonNumber === 'number' &&
        typeof episodeNumber === 'number' &&
        episode
      ) {
        result[toEpisodeId(showId, seasonNumber, episodeNumber)] = episode;
      }
    }
    return result;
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
    const activeIds = new Set(activeShowIds);
    const watchlistIds = new Set(watchlistShowIds);
    const queryCache = this.queryClient.getQueryCache();

    for (const query of queryCache.findAll({ queryKey: queryKeys.episodeDetails() })) {
      if (query.meta?.['tier'] !== 1) continue;
      const showId = query.queryKey[1];
      if (typeof showId !== 'number' || watchlistIds.has(showId)) continue;

      if (!activeIds.has(showId)) {
        queryCache.remove(query);
      } else {
        this.setEpisodeQueryTier(query, 2);
      }
    }
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.episodeDetails() });
  }

  getEpisodeProgress(
    seasonProgress: SeasonProgress,
    episodeNumber: number,
  ): EpisodeProgress | undefined {
    return seasonProgress.episodes.find((e) => e.number === episodeNumber);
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

  private setEpisodeQueryTier(query: Query, tier: PersistenceTier): void {
    const gcTime = tier === 1 ? Infinity : TIER_2_GC_TIME;
    const expectedTier = tier === 1 ? 1 : undefined;
    if (query.gcTime === gcTime && query.meta?.['tier'] === expectedTier) {
      return;
    }

    const meta = tier === 1 ? { persist: true, tier: 1 } : { persist: true };
    const data = query.state.data;
    const dataUpdatedAt = query.state.dataUpdatedAt;

    if (query.getObserversCount() === 0 && data !== undefined) {
      const queryCache = this.queryClient.getQueryCache();
      queryCache.remove(query);
      queryCache.build(
        this.queryClient,
        { ...query.options, queryKey: query.queryKey, gcTime, meta },
        { ...query.state },
      );
      this.queryClient.setQueryData(query.queryKey, data, { updatedAt: dataUpdatedAt });
      return;
    }

    query.gcTime = gcTime;
    query.setOptions({ ...query.options, gcTime, meta });
    if (data !== undefined) {
      this.queryClient.setQueryData(query.queryKey, data, { updatedAt: dataUpdatedAt });
    }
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
        this.setEpisodeQueryTier(existing, 1);
      }
    }

    return this.queryClient.query({
      ...queryOptions,
      staleTime: options?.force ? 0 : 'static',
    });
  }
}
