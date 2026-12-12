import { DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom, map } from 'rxjs';
import { QueryClient } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { dedupeByKey } from '@helper/dedupeByKey';
import { toEpisodeId } from '@helper/toShowId';
import { toUrl } from '@helper/toUrl';
import { translated } from '@helper/translation';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { Show, Translation } from '@type/Trakt';
import { translationSchema } from '@type/Trakt';

export type TranslationEntry = Translation | null;

export interface TranslationQueryOptions<TKey extends readonly unknown[]> {
  queryKey: TKey;
  queryFn: () => Promise<TranslationEntry>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: false;
  meta: { persist: true };
}

export type ShowTranslationQueryOptions = TranslationQueryOptions<
  ReturnType<typeof queryKeys.showTranslation>
>;

export type EpisodeTranslationQueryOptions = TranslationQueryOptions<
  ReturnType<typeof queryKeys.episodeTranslation>
>;

export function isDefaultLanguage(language: string): boolean {
  const normalized = language.toLowerCase();
  return normalized === 'en-us' || normalized === 'en';
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

const SHOW_TRANSLATION_KEY_PREFIX = queryKeys.showTranslations()[0];
const EPISODE_TRANSLATION_KEY_PREFIX = queryKeys.episodeTranslations()[0];

@Injectable({
  providedIn: 'root',
})
export class TranslationService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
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
      if (key === SHOW_TRANSLATION_KEY_PREFIX) {
        this.showCacheVersion.update((version) => version + 1);
      } else if (key === EPISODE_TRANSLATION_KEY_PREFIX) {
        this.episodeCacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  private currentLanguage(): string {
    return this.configService.config.s().language;
  }

  private createQueryOptions<TKey extends readonly unknown[]>(
    queryKey: TKey,
    queryFn: () => Promise<TranslationEntry>,
    enabled: boolean,
  ): TranslationQueryOptions<TKey> {
    return {
      queryKey,
      queryFn,
      enabled,
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
      retry: false,
      meta: { persist: true },
    };
  }

  showTranslationQueryOptions(
    showIdTrakt: number | undefined,
    language = this.currentLanguage(),
  ): ShowTranslationQueryOptions {
    return this.createQueryOptions(
      queryKeys.showTranslation(showIdTrakt, language),
      (): Promise<TranslationEntry> => this.requestShowTranslation(showIdTrakt!, language),
      showIdTrakt != null && !isDefaultLanguage(language),
    );
  }

  episodeTranslationQueryOptions(
    showIdTrakt: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    language = this.currentLanguage(),
  ): EpisodeTranslationQueryOptions {
    return this.createQueryOptions(
      queryKeys.episodeTranslation(showIdTrakt, seasonNumber, episodeNumber, language),
      (): Promise<TranslationEntry> =>
        this.requestEpisodeTranslation(showIdTrakt!, seasonNumber!, episodeNumber!, language),
      showIdTrakt != null &&
        seasonNumber != null &&
        episodeNumber != null &&
        !isDefaultLanguage(language),
    );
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
      this.showTranslationQueryOptions(showIdTrakt, language),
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
      this.episodeTranslationQueryOptions(showIdTrakt, seasonNumber, episodeNumber, language),
      options?.force,
    );
  }

  private async ensureTranslation<TKey extends readonly unknown[]>(
    queryOpts: TranslationQueryOptions<TKey>,
    force?: boolean,
  ): Promise<Translation | undefined> {
    try {
      const result = force
        ? await this.queryClient.fetchQuery({ ...queryOpts, staleTime: 0 })
        : await this.queryClient.ensureQueryData(queryOpts);
      return result ?? undefined;
    } catch (error) {
      if (isNotFound(error)) return undefined;
      throw error;
    }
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
    this.queryClient.removeQueries({
      queryKey: queryKeys.episodeTranslationsByShowId(showIdTrakt),
      predicate: (query) => {
        const [, , season, episode, queryLanguage] = query.queryKey;
        if (queryLanguage === language && query.getObserversCount() > 0) return false;
        return season !== keepSeason || episode !== keepEpisode || queryLanguage !== language;
      },
    });
  }

  removeOrphanedTranslations(activeShowIds: Iterable<number>): void {
    const activeIds = new Set(activeShowIds);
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

  private requestShowTranslation(showIdTrakt: number, language: string): Promise<TranslationEntry> {
    const url = toUrl(API.translationShow, [showIdTrakt, language.substring(0, 2)]);
    return this.requestTranslation(url);
  }

  private requestEpisodeTranslation(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    language: string,
  ): Promise<TranslationEntry> {
    const url = toUrl(API.translationEpisode, [
      showIdTrakt,
      seasonNumber,
      episodeNumber,
      language.substring(0, 2),
    ]);
    return this.requestTranslation(url);
  }

  private requestTranslation(url: string): Promise<TranslationEntry> {
    return lastValueFrom(
      this.http.get<Translation[] | Translation>(url).pipe(
        map((res) => (Array.isArray(res) ? res[0] : res)),
        parseResponse(translationSchema),
        map((translation) => translation ?? null),
        rateLimit(),
      ),
    );
  }
}
