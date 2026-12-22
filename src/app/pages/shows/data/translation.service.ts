import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { QueryClient, type UnusedSkipTokenOptions } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { dedupeByKey } from '@helper/dedupeByKey';
import { cachedHistoryEpisodeIds, cachedHistoryShowIds } from '@helper/history';
import { isHttpNotFound } from '@helper/queryRetry';
import { toEpisodeId } from '@helper/toShowId';
import { isDefaultLanguage, translated } from '@helper/translation';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import type { Translation } from '@type/trakt/common';
import type { Show } from '@type/trakt/show';
import { TranslationApiService } from './translation.api.service';
import type { TranslationEntry } from './translation.types';

@Injectable({
  providedIn: 'root',
})
export class TranslationService {
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly translationApi = inject(TranslationApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly showCacheVersion = signal(0);
  private readonly episodeCacheVersion = signal(0);

  private readonly syncLanguageEviction = effect(() => {
    const language = this.currentLanguage();
    if (this.queryPersistence?.isRestoring()) return;
    this.evictOutdatedTranslations(language);
  });

  constructor() {
    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      const key = event.query.queryKey[0];
      if (
        event.type !== 'updated' &&
        event.type !== 'removed' &&
        !(event.type === 'added' && event.query.state.data !== undefined)
      ) {
        return;
      }
      if (key === queryKeyPrefixes.showTranslations) {
        this.showCacheVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.episodeTranslations) {
        this.episodeCacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  getShowTranslation(show: Show, language = this.currentLanguage()): Translation | undefined {
    this.showCacheVersion();
    if (isDefaultLanguage(language)) return undefined;
    return (
      this.queryClient.getQueryData<TranslationEntry>(
        queryKeys.showTranslation(show.ids.trakt, language),
      ) ?? undefined
    );
  }

  translateShow(show: Show, language = this.currentLanguage()): Show {
    return translated(show, this.getShowTranslation(show, language));
  }

  getEpisodeTranslation(
    show: Show | number,
    seasonNumber: number,
    episodeNumber: number,
    language = this.currentLanguage(),
  ): Translation | undefined {
    this.episodeCacheVersion();
    if (isDefaultLanguage(language)) return undefined;
    const showIdTrakt = typeof show === 'number' ? show : show.ids.trakt;
    return (
      this.queryClient.getQueryData<TranslationEntry>(
        queryKeys.episodeTranslation(showIdTrakt, seasonNumber, episodeNumber, language),
      ) ?? undefined
    );
  }

  async ensureShowTranslation(
    showOrId: Show | number,
    options?: { language?: string; force?: boolean },
  ): Promise<Translation | undefined> {
    const language = options?.language ?? this.currentLanguage();
    if (isDefaultLanguage(language)) return undefined;

    const showIdTrakt = typeof showOrId === 'number' ? showOrId : showOrId.ids.trakt;
    return this.ensureTranslation(
      this.translationApi.showTranslationQueryOptions(showIdTrakt, language),
      options?.force,
    );
  }

  async ensureEpisodeTranslation(
    showOrId: Show | number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { language?: string; force?: boolean },
  ): Promise<Translation | undefined> {
    const language = options?.language ?? this.currentLanguage();
    if (isDefaultLanguage(language)) return undefined;

    const showIdTrakt = typeof showOrId === 'number' ? showOrId : showOrId.ids.trakt;
    return this.ensureTranslation(
      this.translationApi.episodeTranslationQueryOptions(
        showIdTrakt,
        seasonNumber,
        episodeNumber,
        language,
      ),
      options?.force,
    );
  }

  async ensureShowsTranslations(
    shows: Show[],
    options?: { language?: string; force?: boolean },
  ): Promise<void> {
    const language = options?.language ?? this.currentLanguage();
    if (isDefaultLanguage(language)) return;

    const uniqueShows = dedupeByKey(shows, (show) => show.ids.trakt);
    await Promise.all(
      uniqueShows.map((show) =>
        this.ensureShowTranslation(show, { ...options, language }).catch(() => undefined),
      ),
    );
  }

  async ensureEpisodesTranslations(
    episodes: { show: Show; season: number; episode: number }[],
    options?: { language?: string; force?: boolean },
  ): Promise<void> {
    const language = options?.language ?? this.currentLanguage();
    if (isDefaultLanguage(language)) return;

    const uniqueEpisodes = dedupeByKey(episodes, (episode) =>
      toEpisodeId(episode.show.ids.trakt, episode.season, episode.episode),
    );
    await Promise.all(
      uniqueEpisodes.map(({ show, season, episode }) =>
        this.ensureEpisodeTranslation(show, season, episode, { ...options, language }).catch(
          () => undefined,
        ),
      ),
    );
  }

  removeShowTranslation(showIdTrakt: number): void {
    this.queryClient.removeQueries({
      queryKey: queryKeys.showTranslationByShowId(showIdTrakt),
    });
  }

  removeShowsEpisodesTranslation(show: Show | number): void {
    const showIdTrakt = typeof show === 'number' ? show : show.ids.trakt;
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodeTranslationsByShowId(showIdTrakt),
    });
  }

  evictStaleEpisodeTranslations(
    showIdTrakt: number,
    keepSeason: number,
    keepEpisode: number,
    language = this.currentLanguage(),
  ): void {
    const historyEpisodeIds = cachedHistoryEpisodeIds(this.queryClient);
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodeTranslationsByShowId(showIdTrakt),
      predicate: (query) => {
        const [, , season, episode, queryLanguage] = query.queryKey;
        if (queryLanguage === language && query.getObserversCount() > 0) return false;
        if (
          queryLanguage === language &&
          typeof season === 'number' &&
          typeof episode === 'number' &&
          historyEpisodeIds.has(toEpisodeId(showIdTrakt, season, episode))
        ) {
          return false;
        }
        return season !== keepSeason || episode !== keepEpisode || queryLanguage !== language;
      },
    });
  }

  removeOrphanedTranslations(activeShowIds: Iterable<number>): void {
    const activeIds = new Set([...activeShowIds, ...cachedHistoryShowIds(this.queryClient)]);
    this.queryClient.removeQueries({
      queryKey: queryKeys.showTranslations(),
      predicate: (query) => {
        const showId = query.queryKey[1];
        return typeof showId === 'number' && !activeIds.has(showId);
      },
    });
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodeTranslations(),
      predicate: (query) => {
        const showId = query.queryKey[1];
        return typeof showId === 'number' && !activeIds.has(showId);
      },
    });
  }

  evictOutdatedTranslations(language = this.currentLanguage()): void {
    if (isDefaultLanguage(language)) {
      this.clearCache();
      return;
    }

    this.queryClient.removeQueries({
      queryKey: queryKeys.showTranslations(),
      predicate: (query) => query.queryKey[2] !== language,
    });
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodeTranslations(),
      predicate: (query) => query.queryKey[4] !== language,
    });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.showTranslations() });
    this.queryClient.removeQueries({ queryKey: queryKeys.episodeTranslations() });
  }

  private currentLanguage(): string {
    return this.configService.config.signal().language;
  }

  private async ensureTranslation<TKey extends readonly unknown[]>(
    queryOptions: UnusedSkipTokenOptions<TranslationEntry, Error, TranslationEntry, TKey>,
    force?: boolean,
  ): Promise<Translation | undefined> {
    try {
      const result = await this.queryClient.query({
        ...queryOptions,
        staleTime: force ? 0 : 'static',
      });
      return result ?? undefined;
    } catch (error) {
      if (isHttpNotFound(error)) return undefined;
      throw error;
    }
  }
}
