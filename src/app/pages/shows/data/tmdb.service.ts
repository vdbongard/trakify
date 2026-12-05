import { computed, DestroyRef, inject, Injectable, Signal, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { lastValueFrom, map } from 'rxjs';
import { type CreateQueryResult, injectQueries, QueryClient } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { TranslationService } from './translation.service';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@shared/query-persistence';
import { dedupeByKey } from '@helper/dedupeByKey';
import { pick } from '@helper/pick';
import { toUrl } from '@helper/toUrl';
import { translated } from '@helper/translation';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import type { ShowInfo } from '@type/Show';
import {
  TmdbEpisode,
  tmdbEpisodeSchema,
  TmdbSeason,
  tmdbSeasonSchema,
  TmdbShow,
  tmdbShowSchema,
} from '@type/Tmdb';
import type { Show, ShowProgress } from '@type/Trakt';

function pickTmdbEpisode(tmdbEpisode: TmdbEpisode): TmdbEpisode {
  return pick(
    tmdbEpisode,
    'air_date',
    'episode_number',
    'id',
    'name',
    'season_number',
    'still_path',
  );
}

function parseTmdbShow(tmdbShow: TmdbShow): TmdbShow {
  const tmdbShowData = pick(
    tmdbShow,
    'aggregate_credits',
    'created_by',
    'episode_run_time',
    'external_ids',
    'first_air_date',
    'genres',
    'homepage',
    'id',
    'name',
    'networks',
    'next_episode_to_air',
    'number_of_episodes',
    'overview',
    'poster_path',
    'seasons',
    'status',
    'type',
    'videos',
    'vote_average',
    'vote_count',
  );
  if (tmdbShowData.next_episode_to_air) {
    tmdbShowData.next_episode_to_air = pickTmdbEpisode(tmdbShowData.next_episode_to_air);
  }
  if (tmdbShowData.aggregate_credits) {
    tmdbShowData.aggregate_credits = {
      cast: tmdbShowData.aggregate_credits.cast.slice(0, 20),
    };
  }
  if (tmdbShowData.videos) {
    tmdbShowData.videos = {
      results: tmdbShowData.videos.results.filter((video) =>
        ['Trailer', 'Teaser'].includes(video.type),
      ),
    };
  }
  return tmdbShowData;
}

function parseTmdbSeason(tmdbSeason: TmdbSeason): TmdbSeason {
  const tmdbSeasonData = pick(tmdbSeason, 'episodes', 'id', 'name', 'poster_path');
  tmdbSeasonData.episodes = tmdbSeasonData.episodes.map((episode) =>
    pick(episode, 'air_date', 'episode_number', 'id', 'name', 'season_number'),
  );
  return tmdbSeasonData;
}

function isNotFound(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

export interface TmdbQueryOptions<TKey extends readonly unknown[], TData> {
  queryKey: TKey;
  queryFn: () => Promise<TData>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: (failureCount: number, error: Error) => boolean;
  meta: { persist: true };
}

export type TmdbShowQueryOptions = TmdbQueryOptions<
  ReturnType<typeof queryKeys.tmdbShow>,
  TmdbShow
>;
export type TmdbSeasonQueryOptions = TmdbQueryOptions<
  ReturnType<typeof queryKeys.tmdbSeason>,
  TmdbSeason
>;
export type TmdbEpisodeQueryOptions = TmdbQueryOptions<
  ReturnType<typeof queryKeys.tmdbEpisode>,
  TmdbEpisode
>;

const TMDB_SHOW_KEY_PREFIX = queryKeys.tmdbShows()[0];
const TMDB_SEASON_KEY_PREFIX = queryKeys.tmdbSeasons()[0];

@Injectable({
  providedIn: 'root',
})
export class TmdbService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);
  private readonly destroyRef = inject(DestroyRef);
  translationService = inject(TranslationService);

  static tmdbShowExtendedString = '?append_to_response=videos,external_ids,aggregate_credits';

  private readonly cacheVersion = signal(0);

  constructor() {
    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      const key = event.query.queryKey[0];
      if (
        (key === TMDB_SHOW_KEY_PREFIX || key === TMDB_SEASON_KEY_PREFIX) &&
        (event.type === 'updated' ||
          event.type === 'removed' ||
          (event.type === 'added' && event.query.state.data !== undefined))
      ) {
        this.cacheVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  private currentLanguage(): string {
    return this.configService.config.s().language;
  }

  private readonly shouldRetry = (failureCount: number, error: Error): boolean => {
    if (isNotFound(error)) {
      return false;
    }
    const defaultRetry = this.queryClient.getDefaultOptions().queries?.retry;
    if (defaultRetry === false) {
      return false;
    }
    if (typeof defaultRetry === 'number') {
      return failureCount < defaultRetry;
    }
    if (typeof defaultRetry === 'function') {
      return defaultRetry(failureCount, error);
    }
    return failureCount < 3;
  };

  private createQueryOptions<TKey extends readonly unknown[], TData>(
    queryKey: TKey,
    queryFn: () => Promise<TData>,
    enabled: boolean,
  ): TmdbQueryOptions<TKey, TData> {
    return {
      queryKey,
      queryFn,
      enabled,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: { persist: true },
    };
  }

  tmdbShowQueryOptions(
    show: Show | undefined,
    language = this.currentLanguage(),
  ): TmdbShowQueryOptions {
    const tmdbId = show?.ids.tmdb ?? null;
    return this.createQueryOptions(
      queryKeys.tmdbShow(tmdbId, language),
      (): Promise<TmdbShow> => this.requestTmdbShow(show!, language),
      tmdbId != null,
    );
  }

  tmdbSeasonQueryOptions(
    tmdbId: number | null | undefined,
    seasonNumber: number | undefined,
  ): TmdbSeasonQueryOptions {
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
  ): TmdbEpisodeQueryOptions {
    return this.createQueryOptions(
      queryKeys.tmdbEpisode(tmdbId, seasonNumber, episodeNumber),
      (): Promise<TmdbEpisode> => this.requestTmdbEpisode(tmdbId!, seasonNumber!, episodeNumber!),
      tmdbId != null && seasonNumber != null && episodeNumber != null,
    );
  }

  ensureTmdbShow(show: Show, language = this.currentLanguage()): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    return this.queryClient.ensureQueryData(this.tmdbShowQueryOptions(show, language));
  }

  refreshTmdbShow(show: Show, language = this.currentLanguage()): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    return this.queryClient.fetchQuery({
      ...this.tmdbShowQueryOptions(show, language),
      queryFn: (): Promise<TmdbShow> =>
        this.requestTmdbShow(show, language, { forceTranslation: true }),
      staleTime: 0,
    });
  }

  ensureTmdbSeason(tmdbId: number, seasonNumber: number): Promise<TmdbSeason> {
    return this.queryClient.ensureQueryData(this.tmdbSeasonQueryOptions(tmdbId, seasonNumber));
  }

  async syncTmdbEpisode(
    tmdbId: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean },
  ): Promise<void> {
    const queryOpts = this.tmdbEpisodeQueryOptions(tmdbId, seasonNumber, episodeNumber);
    try {
      if (options?.force) {
        await this.queryClient.fetchQuery({ ...queryOpts, staleTime: 0 });
      } else {
        await this.queryClient.ensureQueryData(queryOpts);
      }
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
  }

  translateTmdbEpisode(
    show: Show | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    tmdbEpisode: TmdbEpisode | null | undefined,
  ): TmdbEpisode | undefined {
    if (!tmdbEpisode) return undefined;
    if (!show || seasonNumber == null || episodeNumber == null) return tmdbEpisode;
    return translated(
      tmdbEpisode,
      this.translationService.getEpisodeTranslation(show, seasonNumber, episodeNumber),
    );
  }

  getCachedTmdbShow(
    tmdbId: number | null | undefined,
    language = this.currentLanguage(),
  ): TmdbShow | undefined {
    this.cacheVersion();
    if (tmdbId == null) return undefined;
    return this.queryClient.getQueryData<TmdbShow>(queryKeys.tmdbShow(tmdbId, language));
  }

  getCachedTmdbSeason(
    tmdbId: number | null | undefined,
    seasonNumber: number,
  ): TmdbSeason | undefined {
    this.cacheVersion();
    if (tmdbId == null) return undefined;
    return this.queryClient.getQueryData<TmdbSeason>(queryKeys.tmdbSeason(tmdbId, seasonNumber));
  }

  getTmdbEpisode(show: Show, seasonNumber: number, episodeNumber: number): TmdbEpisode | undefined {
    if (show.ids.tmdb == null) throw Error('Tmdb id is empty (getTmdbEpisode)');
    const tmdbSeason = this.getCachedTmdbSeason(show.ids.tmdb, seasonNumber);
    return tmdbSeason?.episodes?.find((episode) => episode.episode_number === episodeNumber);
  }

  toTmdbSeason(show: Show, showProgress: ShowProgress | undefined): TmdbSeason | undefined {
    if (!showProgress?.next_episode) return;
    if (show.ids.tmdb == null) return;

    return this.getCachedTmdbSeason(show.ids.tmdb, showProgress.next_episode.season);
  }

  removeShow(showIdTmdb: number): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbShowById(showIdTmdb) });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbShows() });
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbSeasons() });
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbEpisodes() });
  }

  getTmdbShowQueries(shows: Signal<Show[] | undefined>): Signal<CreateQueryResult<TmdbShow>[]> {
    return injectQueries(() => {
      const language = this.currentLanguage();
      const uniqueShows = dedupeByKey(
        (shows() ?? []).filter((show) => show.ids.tmdb != null),
        (show) => show.ids.tmdb!,
      );
      return {
        queries: uniqueShows.map((show) => this.tmdbShowQueryOptions(show, language)),
      };
    });
  }

  getShowsInfosWithTmdb(
    tmdbShowQueries: Signal<CreateQueryResult<TmdbShow>[]>,
    showsInfosWithoutTmdb: Signal<ShowInfo[]>,
  ): Signal<ShowInfo[]> {
    return computed(() => {
      const tmdbById = new Map<number, TmdbShow>();
      for (const query of tmdbShowQueries()) {
        const tmdbShow = query.data();
        if (tmdbShow) {
          tmdbById.set(tmdbShow.id, tmdbShow);
        }
      }
      return showsInfosWithoutTmdb().map((showInfos) => {
        const tmdbShow =
          showInfos.show.ids.tmdb != null ? tmdbById.get(showInfos.show.ids.tmdb) : undefined;
        const show = this.translationService.translateShow(showInfos.show);
        return { ...showInfos, show, tmdbShow };
      });
    });
  }

  private async requestTmdbShow(
    show: Show,
    language: string,
    options?: { forceTranslation?: boolean },
  ): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    const url = toUrl(API.tmdbShow, [show.ids.tmdb, TmdbService.tmdbShowExtendedString]);
    const [tmdbShow, showTranslation] = await Promise.all([
      lastValueFrom(
        this.http
          .get<TmdbShow>(url)
          .pipe(map(parseTmdbShow), parseResponse(tmdbShowSchema), rateLimit()),
      ),
      language !== 'en-US'
        ? this.translationService
            .ensureShowTranslation(show, {
              language,
              persist: true,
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
