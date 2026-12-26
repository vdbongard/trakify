import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { type CreateQueryResult, injectQueries, QueryClient } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { TranslationService } from './translation.service';
import { TmdbApiService } from './tmdb.api.service';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import { isHttpNotFound } from '@helper/queryRetry';
import { uniqueTmdbShows } from './tmdb-show-queries.helpers';
import { translated } from '@helper/translation';
import type { ShowInfo } from '@type/Show';
import type { TmdbEpisode, TmdbSeason } from '@type/tmdb/episode';
import type { TmdbShow } from '@type/tmdb/show';
import type { ShowProgress } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';

@Injectable({
  providedIn: 'root',
})
export class TmdbService {
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);
  private readonly tmdbApi = inject(TmdbApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translationService = inject(TranslationService);

  private readonly showVersions = new Map<number, WritableSignal<number>>();
  private readonly seasonVersions = new Map<number, WritableSignal<number>>();

  constructor() {
    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      const key = event.query.queryKey[0];
      const tmdbId = event.query.queryKey[1];
      if (
        typeof tmdbId !== 'number' ||
        !(
          event.type === 'updated' ||
          event.type === 'removed' ||
          (event.type === 'added' && event.query.state.data !== undefined)
        )
      ) {
        return;
      }

      if (key === queryKeyPrefixes.tmdbShows) {
        this.showVersions.get(tmdbId)?.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.tmdbSeasons) {
        this.seasonVersions.get(tmdbId)?.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  ensureTmdbShow(show: Show, language = this.currentLanguage()): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    this.tmdbApi.promoteTmdbShowPersistence(show.ids.tmdb, language);
    return this.queryClient.query({
      ...this.tmdbApi.tmdbShowQueryOptions(show, language),
      staleTime: 'static',
    });
  }

  async refreshTmdbShow(show: Show, language = this.currentLanguage()): Promise<TmdbShow> {
    if (show.ids.tmdb == null) throw new Error('No TMDB id');
    const detail = await this.queryClient.query({
      ...this.tmdbApi.tmdbShowDetailQueryOptions(show, language, { forceTranslation: true }),
      staleTime: 0,
    });
    const summary = this.queryClient.getQueryData<TmdbShow>(
      queryKeys.tmdbShow(show.ids.tmdb, language),
    );
    return { ...summary!, ...detail };
  }

  ensureTmdbSeason(tmdbId: number, seasonNumber: number): Promise<TmdbSeason> {
    return this.queryClient.query({
      ...this.tmdbApi.tmdbSeasonQueryOptions(tmdbId, seasonNumber),
      staleTime: 'static',
    });
  }

  async syncTmdbEpisode(
    tmdbId: number,
    seasonNumber: number,
    episodeNumber: number,
    options?: { force?: boolean },
  ): Promise<void> {
    const queryOptions = this.tmdbApi.tmdbEpisodeQueryOptions(tmdbId, seasonNumber, episodeNumber);
    try {
      await this.queryClient.query({
        ...queryOptions,
        staleTime: options?.force ? 0 : 'static',
      });
    } catch (error) {
      if (isHttpNotFound(error)) return;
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
    if (tmdbId == null) return undefined;
    this.getVersionSignal(this.showVersions, tmdbId)();
    return this.queryClient.getQueryData<TmdbShow>(queryKeys.tmdbShow(tmdbId, language));
  }

  getCachedTmdbSeason(
    tmdbId: number | null | undefined,
    seasonNumber: number,
  ): TmdbSeason | undefined {
    if (tmdbId == null) return undefined;
    this.getVersionSignal(this.seasonVersions, tmdbId)();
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
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbShowDetailById(showIdTmdb) });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbShows() });
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbShowDetails() });
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbSeasons() });
    this.queryClient.removeQueries({ queryKey: queryKeys.tmdbEpisodes() });
  }

  getTmdbShowQueries(
    shows: Signal<Show[] | undefined>,
    options?: { shouldPersist?: (show: Show) => boolean },
  ): Signal<CreateQueryResult<TmdbShow>[]> {
    return injectQueries(() => {
      const language = this.currentLanguage();
      const uniqueShows = uniqueTmdbShows(shows() ?? []);
      return {
        queries: uniqueShows.map((show) =>
          this.tmdbApi.tmdbShowQueryOptions(show, language, {
            persist: options?.shouldPersist ? options.shouldPersist(show) : true,
          }),
        ),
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

  private currentLanguage(): string {
    return this.configService.config.signal().language;
  }

  private getVersionSignal(
    map: Map<number, WritableSignal<number>>,
    tmdbId: number,
  ): WritableSignal<number> {
    let version = map.get(tmdbId);
    if (!version) {
      version = signal(0);
      map.set(tmdbId, version);
    }
    return version;
  }
}
