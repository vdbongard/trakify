import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, map, Observable } from 'rxjs';
import { infiniteQueryOptions, QueryClient, queryOptions } from '@tanstack/angular-query';
import { addDays, isPast } from 'date-fns';
import { TranslationService } from './translation.service';
import { SeasonApiService } from './season.api.service';
import { ListService } from '../../lists/data/list.service';
import { fetchParsed } from '@helper/fetchParsed';
import { parseEpisode } from '@helper/episodes';
import { isShowEnded } from '@helper/isShowEnded';
import { createNon404Retry } from '@helper/queryRetry';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import { DISCOVERY_STALE_TIME, TIER_2_GC_TIME, UPCOMING_DAYS } from '@constants';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { PersistenceTier } from '@shared/query-persistence';
import type { TaggedInfiniteQueryOptions, TaggedQueryOptions } from '@type/Query';
import type { TmdbShow } from '@type/tmdb/show';
import { Episode, EpisodeFull, episodeFullSchema } from '@type/trakt/episode';
import { EpisodeAiring, episodeAiringSchema, Show } from '@type/trakt/show';
import type { AddToHistoryResponse, RemoveFromHistoryResponse } from '@type/TraktResponse';
import { formatForTraktApi } from '../pages/upcoming/upcoming.helpers';

@Injectable({
  providedIn: 'root',
})
export class EpisodeApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly translationService = inject(TranslationService);
  private readonly seasonApi = inject(SeasonApiService);
  private readonly listService = inject(ListService, { optional: true });

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  episodeQueryOptions(
    showIdTrakt: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    options?: { tier?: PersistenceTier; warmTranslation?: boolean },
  ): TaggedQueryOptions<EpisodeFull, ReturnType<typeof queryKeys.episode>> {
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

    return queryOptions({
      queryKey,
      queryFn: (): Promise<EpisodeFull> =>
        this.requestEpisode(showIdTrakt!, seasonNumber!, episodeNumber!, {
          warmTranslation: options?.warmTranslation,
        }),
      enabled,
      staleTime: Infinity,
      gcTime: isTier1 ? Infinity : TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: isTier1 ? { persist: true, tier: 1 } : { persist: true },
    });
  }

  showEpisodesQueryOptions(
    tmdbShow: TmdbShow | null | undefined,
    show: Show | undefined,
  ): TaggedQueryOptions<
    Record<string, EpisodeFull[] | undefined>,
    ReturnType<typeof queryKeys.episodes>
  > {
    return queryOptions({
      queryKey: queryKeys.episodes(show?.ids.trakt),
      queryFn: (): Promise<Record<string, EpisodeFull[] | undefined>> =>
        this.fetchEpisodesFromShow(tmdbShow ?? null, show!),
      enabled: !!tmdbShow && !!show && !isShowEnded(tmdbShow),
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
    });
  }

  upcomingEpisodesQueryOptions(): TaggedInfiniteQueryOptions<
    EpisodeAiring[],
    ReturnType<typeof queryKeys.upcomingEpisodes>
  > {
    return infiniteQueryOptions({
      queryKey: queryKeys.upcomingEpisodes(),
      queryFn: async ({ pageParam }): Promise<EpisodeAiring[]> => {
        const airings = await this.fetchCalendar(
          UPCOMING_DAYS,
          formatForTraktApi(addDays(new Date(), pageParam * UPCOMING_DAYS)),
        );
        return airings.filter((airing) => !isPast(airing.first_aired));
      },
      initialPageParam: 0,
      getNextPageParam: (_lastPage, _allPages, lastPageParam): number => lastPageParam + 1,
    });
  }

  async fetchEpisodesFromShow(
    tmdbShow: TmdbShow | null,
    show: Show,
  ): Promise<Record<string, EpisodeFull[] | undefined>> {
    if (!tmdbShow) return {};
    const entries = await Promise.all(
      tmdbShow.seasons.map(async (season): Promise<[number, EpisodeFull[] | undefined]> => {
        try {
          const episodes = await this.seasonApi.getSeasonEpisodes<EpisodeFull>(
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
