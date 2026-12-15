import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, map } from 'rxjs';
import { QueryClient, queryOptions } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { TranslationService } from './translation.service';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@shared/query-persistence';
import { createNon404Retry } from '@helper/queryRetry';
import { toUrl } from '@helper/toUrl';
import { isDefaultLanguage, translated } from '@helper/translation';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import type { TaggedQueryOptions } from '@type/Query';
import {
  TmdbEpisode,
  tmdbEpisodeSchema,
  TmdbSeason,
  tmdbSeasonSchema,
  TmdbShow,
  tmdbShowSchema,
} from '@type/Tmdb';
import type { Show } from '@type/Trakt';
import {
  parseTmdbSeason,
  parseTmdbShow,
  pickTmdbEpisode,
  TMDB_SHOW_EXTENDED_STRING,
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

  tmdbShowQueryOptions(
    show: Show | undefined,
    language = this.currentLanguage(),
    options?: { forceTranslation?: boolean },
  ): TaggedQueryOptions<TmdbShow, ReturnType<typeof queryKeys.tmdbShow>> {
    const tmdbId = show?.ids.tmdb ?? null;
    return this.createQueryOptions(
      queryKeys.tmdbShow(tmdbId, language),
      (): Promise<TmdbShow> => this.requestTmdbShow(show!, language, options),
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

  private currentLanguage(): string {
    return this.configService.config.s().language;
  }

  private createQueryOptions<TData, TKey extends readonly unknown[]>(
    queryKey: TKey,
    queryFn: () => Promise<TData>,
    enabled: boolean,
  ): TaggedQueryOptions<TData, TKey> {
    return queryOptions({
      queryKey,
      queryFn,
      enabled,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: { persist: true },
    });
  }

  private async requestTmdbShow(
    show: Show,
    language: string,
    options?: { forceTranslation?: boolean },
  ): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    const url = toUrl(API.tmdbShow, [show.ids.tmdb, TMDB_SHOW_EXTENDED_STRING]);
    const [tmdbShow, showTranslation] = await Promise.all([
      lastValueFrom(
        this.http
          .get<TmdbShow>(url)
          .pipe(map(parseTmdbShow), parseResponse(tmdbShowSchema), rateLimit()),
      ),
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
    return lastValueFrom(
      this.http
        .get<TmdbSeason>(url)
        .pipe(map(parseTmdbSeason), parseResponse(tmdbSeasonSchema), rateLimit()),
    );
  }

  private requestTmdbEpisode(
    tmdbId: number,
    seasonNumber: number,
    episodeNumber: number,
  ): Promise<TmdbEpisode> {
    const url = toUrl(API.tmdbEpisode, [tmdbId, seasonNumber, episodeNumber]);
    return lastValueFrom(
      this.http
        .get<TmdbEpisode>(url)
        .pipe(map(pickTmdbEpisode), parseResponse(tmdbEpisodeSchema), rateLimit()),
    );
  }
}
