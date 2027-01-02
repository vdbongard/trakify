import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Query, QueryClient, queryOptions } from '@tanstack/angular-query';
import { ConfigService } from '@core/config/config.service';
import { TranslationService } from '@core/data/translations/translation.service';
import {
  DISCOVERY_GC_TIME,
  DISCOVERY_STALE_TIME,
  TIER_2_GC_TIME,
  TIER_2_QUERY_DEFAULTS,
  TMDB_RATE_LIMIT_CONFIG,
  TMDB_SHOW_EXTENDED_STRING,
} from '@constants';
import { API } from '@core/http/api';
import { queryKeys } from '@core/query/query-keys';
import { fetchParsed } from '@core/http/fetch-parsed';
import { createNon404Retry } from '@core/query/query-retry';
import { toUrl } from '@core/http/to-url';
import { isDefaultLanguage, translated } from '@core/data/translations/translation.helpers';
import type { TaggedQueryOptions } from '@type/Query';
import { TmdbEpisode, tmdbEpisodeSchema, TmdbSeason, tmdbSeasonSchema } from '@type/tmdb/episode';
import { TmdbShow, TmdbShowDetail, tmdbShowSchema } from '@type/tmdb/show';
import type { Show } from '@type/trakt/show';
import {
  parseTmdbSeason,
  parseTmdbShowDetail,
  parseTmdbShowSummary,
  pickTmdbEpisode,
} from './tmdb.helpers';

@Injectable({
  providedIn: 'root',
})
export class TmdbApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);
  private readonly translationService = inject(TranslationService);

  private readonly shouldRetry = createNon404Retry(this.queryClient);
  private readonly tier2Defaults = {
    ...TIER_2_QUERY_DEFAULTS,
    retry: this.shouldRetry,
  };

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.tmdbShows(), this.tier2Defaults);
  }

  promoteTmdbShowPersistence(
    tmdbId: number,
    language: string,
    options?: { emitCacheUpdate?: boolean; forceCacheUpdate?: boolean },
  ): void {
    const queryKey = queryKeys.tmdbShow(tmdbId, language);
    const existing = this.queryClient.getQueryCache().find({ queryKey, exact: true });
    if (!existing) return;
    if (!options?.forceCacheUpdate && existing.meta?.['persist'] === true) return;

    this.applyTier2Persistence(existing);
    const { data, dataUpdatedAt } = existing.state;
    if (options?.emitCacheUpdate !== false && data !== undefined) {
      this.queryClient.setQueryData(queryKey, data, { updatedAt: dataUpdatedAt });
    }
  }

  tmdbShowQueryOptions(
    show: Show | undefined,
    language = this.currentLanguage(),
    options?: { forceTranslation?: boolean; persist?: boolean },
  ): TaggedQueryOptions<TmdbShow, ReturnType<typeof queryKeys.tmdbShow>> {
    const tmdbId = show?.ids.tmdb ?? null;
    const queryKey = queryKeys.tmdbShow(tmdbId, language);
    const shouldPersist = this.resolveAndPromoteShowPersistence(
      tmdbId,
      language,
      queryKey,
      options?.persist,
    );

    return this.createQueryOptions(
      queryKey,
      (): Promise<TmdbShow> => this.requestTmdbShowSummary(show!, language, options),
      tmdbId != null,
      shouldPersist,
    );
  }

  tmdbShowDetailQueryOptions(
    show: Show | undefined,
    language = this.currentLanguage(),
    options?: { forceTranslation?: boolean },
  ): TaggedQueryOptions<TmdbShowDetail, ReturnType<typeof queryKeys.tmdbShowDetail>> {
    const tmdbId = show?.ids.tmdb ?? null;
    return this.createQueryOptions(
      queryKeys.tmdbShowDetail(tmdbId, language),
      (): Promise<TmdbShowDetail> => this.requestTmdbShowDetail(show!, language, options),
      tmdbId != null,
    );
  }

  tmdbSeasonQueryOptions(
    tmdbId: number | null | undefined,
    seasonNumber: number | undefined,
  ): TaggedQueryOptions<TmdbSeason, ReturnType<typeof queryKeys.tmdbSeason>> {
    return this.createQueryOptions(
      queryKeys.tmdbSeason(tmdbId, seasonNumber),
      (): Promise<TmdbSeason> => this.requestTmdbSeason(tmdbId!, seasonNumber!),
      tmdbId != null && seasonNumber != null,
    );
  }

  tmdbEpisodeQueryOptions(
    tmdbId: number | null | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
  ): TaggedQueryOptions<TmdbEpisode, ReturnType<typeof queryKeys.tmdbEpisode>> {
    return this.createQueryOptions(
      queryKeys.tmdbEpisode(tmdbId, seasonNumber, episodeNumber),
      (): Promise<TmdbEpisode> => this.requestTmdbEpisode(tmdbId!, seasonNumber!, episodeNumber!),
      tmdbId != null && seasonNumber != null && episodeNumber != null,
    );
  }

  private applyTier2Persistence(
    existing: Query<unknown, Error, unknown, readonly unknown[]>,
  ): void {
    if (existing.getObserversCount() === 0 && existing.state.data !== undefined) {
      // Rebuild observerless queries so TanStack clears any armed DISCOVERY_GC_TIME timer.
      const queryCache = this.queryClient.getQueryCache();
      queryCache.remove(existing);
      queryCache.build(
        this.queryClient,
        { ...existing.options, queryKey: existing.queryKey, ...this.tier2Defaults },
        { ...existing.state },
      );
      return;
    }
    existing.gcTime = TIER_2_GC_TIME;
    existing.setOptions({ ...existing.options, ...this.tier2Defaults });
  }

  private resolveAndPromoteShowPersistence(
    tmdbId: number | null,
    language: string,
    queryKey: ReturnType<typeof queryKeys.tmdbShow>,
    requestedPersist: boolean | undefined,
  ): boolean {
    if (tmdbId == null) return requestedPersist !== false;
    const existing = this.queryClient.getQueryCache().find({ queryKey, exact: true });
    const existingPersisted = existing?.meta?.['persist'] === true;
    const shouldPersist = requestedPersist !== false || existingPersisted;

    if (shouldPersist && existing && !existingPersisted) {
      queueMicrotask(() =>
        this.promoteTmdbShowPersistence(tmdbId, language, { forceCacheUpdate: true }),
      );
    }
    return shouldPersist;
  }

  private currentLanguage(): string {
    return this.configService.config.signal().language;
  }

  private createQueryOptions<TData, TKey extends readonly unknown[]>(
    queryKey: TKey,
    queryFn: () => Promise<TData>,
    enabled: boolean,
    persist = true,
  ): TaggedQueryOptions<TData, TKey> {
    if (!persist) {
      // Explicit persist: false and gcTime override the queryKeys.tmdbShows() prefix defaults.
      return queryOptions({
        queryKey,
        queryFn,
        enabled,
        staleTime: DISCOVERY_STALE_TIME,
        gcTime: DISCOVERY_GC_TIME,
        refetchOnWindowFocus: false,
        retry: this.shouldRetry,
        meta: { persist: false },
      });
    }
    return queryOptions({
      queryKey,
      queryFn,
      enabled,
      ...this.tier2Defaults,
    });
  }

  private async requestTmdbShowSummary(
    show: Show,
    language: string,
    options?: { forceTranslation?: boolean },
  ): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    const url = toUrl(API.tmdbShow, [show.ids.tmdb, '']);
    return this.fetchTranslatedTmdbShow(show, url, parseTmdbShowSummary, language, options);
  }

  private async requestTmdbShowDetail(
    show: Show,
    language: string,
    options?: { forceTranslation?: boolean },
  ): Promise<TmdbShowDetail> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    const url = toUrl(API.tmdbShow, [show.ids.tmdb, TMDB_SHOW_EXTENDED_STRING]);
    const parsed = await this.fetchTranslatedTmdbShow(
      show,
      url,
      (raw) => ({ ...parseTmdbShowSummary(raw), ...parseTmdbShowDetail(raw) }),
      language,
      options,
    );
    this.promoteTmdbShowPersistence(show.ids.tmdb, language, { emitCacheUpdate: false });
    this.queryClient.setQueryData(
      queryKeys.tmdbShow(show.ids.tmdb, language),
      parseTmdbShowSummary(parsed),
    );
    return parseTmdbShowDetail(parsed);
  }

  private async fetchTranslatedTmdbShow(
    show: Show,
    url: string,
    parser: (tmdbShow: TmdbShow) => TmdbShow,
    language: string,
    options?: { forceTranslation?: boolean },
  ): Promise<TmdbShow> {
    const [tmdbShow, showTranslation] = await Promise.all([
      fetchParsed(this.http.get<TmdbShow>(url), tmdbShowSchema, {
        transformBeforeParse: parser,
        rateLimit: TMDB_RATE_LIMIT_CONFIG,
      }),
      !isDefaultLanguage(language)
        ? this.translationService
            .ensureShowTranslation(show, {
              language,
              ...(options?.forceTranslation ? { force: true } : {}),
            })
            .catch(() => undefined)
        : Promise.resolve(undefined),
    ]);
    return translated(tmdbShow, showTranslation);
  }

  private requestTmdbSeason(tmdbId: number, seasonNumber: number): Promise<TmdbSeason> {
    const url = toUrl(API.tmdbSeason, [tmdbId, seasonNumber]);
    return fetchParsed(this.http.get<TmdbSeason>(url), tmdbSeasonSchema, {
      transformBeforeParse: parseTmdbSeason,
      rateLimit: TMDB_RATE_LIMIT_CONFIG,
    });
  }

  private requestTmdbEpisode(
    tmdbId: number,
    seasonNumber: number,
    episodeNumber: number,
  ): Promise<TmdbEpisode> {
    const url = toUrl(API.tmdbEpisode, [tmdbId, seasonNumber, episodeNumber]);
    return fetchParsed(this.http.get<TmdbEpisode>(url), tmdbEpisodeSchema, {
      transformBeforeParse: pickTmdbEpisode,
      rateLimit: TMDB_RATE_LIMIT_CONFIG,
    });
  }
}
