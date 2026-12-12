import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, map, Observable, ReplaySubject, throwError } from 'rxjs';
import { type Query, QueryClient } from '@tanstack/angular-query';
import { fetchParsed } from '@helper/fetchParsed';
import { ShowService } from './show.service';
import { TranslationService } from './translation.service';
import { SeasonService } from './season.service';
import { ListService } from '../../lists/data/list.service';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { toEpisodeId } from '@helper/toShowId';
import { translated, translatedOrUndefined } from '@helper/translation';
import { pick } from '@helper/pick';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import { API } from '@shared/api';
import { episodeBatchWindowMs } from '@constants';
import { queryKeys } from '@shared/query-keys';
import { type PersistenceTier, TIER_2_GC_TIME } from '@shared/query-persistence';
import { createNon404Retry, isHttpNotFound } from '@helper/queryRetry';
import {
  Episode,
  EpisodeAiring,
  episodeAiringSchema,
  EpisodeFull,
  episodeFullSchema,
  EpisodeProgress,
  SeasonProgress,
  Show,
  ShowProgress,
} from '@type/Trakt';
import type { AddToHistoryResponse, RemoveFromHistoryResponse } from '@type/TraktResponse';
import { TmdbShow } from '@type/Tmdb';
import { CustomEpisode } from '@type/Episode';

const EPISODE_KEY_PREFIX = queryKeys.episodeDetails()[0];

function parseEpisode(episode: EpisodeFull): EpisodeFull {
  return pick(
    episode,
    'first_aired',
    'ids',
    'number',
    'overview',
    'season',
    'title',
    'translations',
  );
}

export interface EpisodeQueryOptions {
  queryKey: ReturnType<typeof queryKeys.episode>;
  queryFn: () => Promise<EpisodeFull>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: (failureCount: number, error: Error) => boolean;
  meta: { persist: true; tier?: 1 };
}

interface PendingEpisodeBatch<T> {
  entries: CustomEpisode[];
  result: ReplaySubject<T>;
  timer?: ReturnType<typeof setTimeout>;
}

class EpisodeBatchQueue<T> {
  private pending: PendingEpisodeBatch<T> | undefined;

  constructor(private readonly send: (entries: CustomEpisode[]) => Observable<T>) {}

  add(entry: CustomEpisode): Observable<T> {
    const batch = this.pending ?? this.startBatch();
    batch.entries.push(entry);
    clearTimeout(batch.timer);
    batch.timer = setTimeout(() => this.flush(), episodeBatchWindowMs);
    return batch.result.asObservable();
  }

  flush(): void {
    const batch = this.pending;
    if (!batch) return;
    this.pending = undefined;
    clearTimeout(batch.timer);
    this.send(batch.entries).subscribe({
      next: (response) => {
        batch.result.next(response);
        batch.result.complete();
      },
      error: (error: unknown) => batch.result.error(error),
    });
  }

  private startBatch(): PendingEpisodeBatch<T> {
    const batch: PendingEpisodeBatch<T> = { entries: [], result: new ReplaySubject<T>(1) };
    this.pending = batch;
    return batch;
  }
}

@Injectable({
  providedIn: 'root',
})
export class EpisodeService {
  http = inject(HttpClient);
  showService = inject(ShowService);
  translationService = inject(TranslationService);
  seasonService = inject(SeasonService);
  private readonly queryClient = inject(QueryClient);
  private readonly listService = inject(ListService, { optional: true });
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly cacheVersion = signal(0);
  private destroyed = false;

  constructor() {
    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.query.queryKey[0] === EPISODE_KEY_PREFIX &&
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

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  private isOnWatchlist(showIdTrakt: number): boolean {
    return (
      this.listService?.watchlist().some((item) => item.show.ids.trakt === showIdTrakt) ?? false
    );
  }

  private isTier1Episode(
    queryKey: ReturnType<typeof queryKeys.episode>,
    showIdTrakt: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    requestedTier?: PersistenceTier,
  ): boolean {
    if (requestedTier === 1) return true;
    const existing = this.queryClient.getQueryCache().find({ queryKey });
    if (existing?.meta?.['tier'] === 1) return true;
    return (
      showIdTrakt != null &&
      seasonNumber === 1 &&
      episodeNumber === 1 &&
      this.isOnWatchlist(showIdTrakt)
    );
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

  episodeQueryOptions(
    showIdTrakt: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    options?: { tier?: PersistenceTier },
  ): EpisodeQueryOptions {
    const validSeason = seasonNumber != null && !Number.isNaN(seasonNumber);
    const validEpisode = episodeNumber != null && !Number.isNaN(episodeNumber);
    const enabled = showIdTrakt != null && validSeason && validEpisode;
    const queryKey = queryKeys.episode(
      showIdTrakt,
      validSeason ? seasonNumber : undefined,
      validEpisode ? episodeNumber : undefined,
    );
    const isTier1 = this.isTier1Episode(
      queryKey,
      showIdTrakt,
      validSeason ? seasonNumber : undefined,
      validEpisode ? episodeNumber : undefined,
      options?.tier,
    );

    return {
      queryKey,
      queryFn: (): Promise<EpisodeFull> =>
        this.requestEpisode(showIdTrakt!, seasonNumber!, episodeNumber!),
      enabled,
      staleTime: Infinity,
      gcTime: isTier1 ? Infinity : TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: isTier1 ? { persist: true, tier: 1 } : { persist: true },
    };
  }

  private ensureRawEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean; tier?: PersistenceTier },
  ): Promise<EpisodeFull> {
    const queryOpts = this.episodeQueryOptions(showIdTrakt, seasonNumber, episodeNumber, {
      tier: options?.tier,
    });
    if (queryOpts.meta.tier === 1) {
      const existing = this.queryClient.getQueryCache().find({ queryKey: queryOpts.queryKey });
      if (existing) {
        this.setEpisodeQueryTier(existing, 1);
      }
    }

    const requestOptions: EpisodeQueryOptions = {
      ...queryOpts,
      queryFn: (): Promise<EpisodeFull> =>
        this.requestEpisode(showIdTrakt, seasonNumber, episodeNumber, { warmTranslation: false }),
    };

    return options?.force
      ? this.queryClient.fetchQuery({ ...requestOptions, staleTime: 0 })
      : this.queryClient.ensureQueryData(requestOptions);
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

  private readonly episodeBatch = new EpisodeBatchQueue<AddToHistoryResponse>((episodes) => {
    const watchedAt = episodes[episodes.length - 1].watchedAt;
    if (!watchedAt) return throwError(() => new Error('watchedAt is undefined'));
    return this.addEpisodes(
      episodes.map((entry) => entry.episode),
      watchedAt,
    );
  });

  private readonly removeBatch = new EpisodeBatchQueue<RemoveFromHistoryResponse>((episodes) =>
    this.removeEpisodes(episodes.map((entry) => entry.episode)),
  );

  addEpisodes(episodes: Episode[], watchedAt = new Date()): Observable<AddToHistoryResponse> {
    return this.http.post<AddToHistoryResponse>(API.syncHistory, {
      episodes: episodes.map((episode) => ({ ids: episode.ids })),
      watched_at: watchedAt.toISOString(),
    });
  }

  removeEpisodes(episodes: Episode[]): Observable<RemoveFromHistoryResponse> {
    return this.http.post<RemoveFromHistoryResponse>(API.syncHistoryRemove, {
      episodes: episodes.map((episode) => ({ ids: episode.ids })),
    });
  }

  addEpisode(
    episode: Episode,
    watchedAt = new Date(),
    options: { batch?: boolean } = {},
  ): Observable<AddToHistoryResponse> {
    if (!options.batch) {
      return this.addEpisodes([episode], watchedAt);
    }

    return this.episodeBatch.add({ episode, watchedAt });
  }

  removeEpisode(
    episode: Episode,
    options: { batch?: boolean } = {},
  ): Observable<RemoveFromHistoryResponse> {
    if (!options.batch) {
      return this.removeEpisodes([episode]);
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

  async fetchEpisodesFromShow(
    tmdbShow: TmdbShow | null,
    show: Show,
  ): Promise<Record<string, EpisodeFull[] | undefined>> {
    if (!tmdbShow) return {};
    const entries = await Promise.all(
      tmdbShow.seasons.map(async (season): Promise<[number, EpisodeFull[] | undefined]> => {
        try {
          const episodes = await this.seasonService.getSeasonEpisodes<EpisodeFull>(
            show,
            season.season_number,
          );
          return [season.season_number, episodes];
        } catch {
          return [season.season_number, []];
        }
      }),
    );
    return Object.fromEntries(entries);
  }

  fetchCalendar(days: number, date: string): Promise<EpisodeAiring[]> {
    return fetchParsed(
      this.http.get<EpisodeAiring[]>(toUrl(API.calendar, [date, days])),
      episodeAiringSchema.array(),
    );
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

  private async requestEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { warmTranslation?: boolean },
  ): Promise<EpisodeFull> {
    const url = toUrl(API.episode, [showIdTrakt, seasonNumber, episodeNumber]);
    const episodePromise = lastValueFrom(
      this.http
        .get<EpisodeFull>(url)
        .pipe(map(parseEpisode), parseResponse(episodeFullSchema), rateLimit()),
    );

    if (options?.warmTranslation === false) {
      return episodePromise;
    }

    const [episode] = await Promise.all([
      episodePromise,
      this.translationService
        .ensureEpisodeTranslation(showIdTrakt, seasonNumber, episodeNumber)
        .catch(() => undefined),
    ]);
    return episode;
  }
}
