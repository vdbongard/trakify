import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { TIER_1_QUERY_DEFAULTS, TIER_2_QUERY_DEFAULTS } from '@constants';
import { markEpisodeWatched, unmarkEpisodeWatched } from '@helper/episodes';
import { isNextEpisodeOrLater } from '@helper/shows';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import type { StageSyncOptions } from '@type/Sync';
import type { Episode, EpisodeFull } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show } from '@type/trakt/show';
import { ShowApiService } from './show.api.service';
import {
  applyEpisodeSeenToDetail,
  applyEpisodeUnseenToDetail,
  applySeasonSeenToDetail,
  applySeasonUnseenToDetail,
  applyShowSeenToDetail,
  mergeDetailIntoOverviewEntry,
} from './show-progress-cache.helpers';
import {
  getOverviewEntry,
  invalidateStaleShowProgressDetails,
  reconcileAiredProgressQueries,
  removeOrphanedProgressFromCache,
  removeShowProgressFromCache,
  setOverviewEntry,
} from './show-progress-query.helpers';

@Injectable({
  providedIn: 'root',
})
export class ShowProgressCacheService {
  private readonly queryClient = inject(QueryClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly showApi = inject(ShowApiService);

  private readonly showsProgressOverviewVersion = signal(0);
  private readonly showProgressVersion = signal(0);

  readonly showsProgressOverview = computed<ShowsProgressOverviewMap>(() => {
    this.showsProgressOverviewVersion();
    return (
      this.queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview()) ??
      {}
    );
  });

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.showsProgressOverview(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showProgresses(), TIER_2_QUERY_DEFAULTS);

    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== 'updated' &&
        event.type !== 'removed' &&
        !(event.type === 'added' && event.query.state.data !== undefined)
      ) {
        return;
      }

      const key = event.query.queryKey[0];
      if (key === queryKeyPrefixes.showsProgressOverview) {
        this.showsProgressOverviewVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.showProgress) {
        this.showProgressVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  hasShowsProgressOverviewCache(): boolean {
    this.showsProgressOverviewVersion();
    return (
      this.queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview()) !==
      undefined
    );
  }

  getShowProgressOverview(showIdTrakt: number): ShowProgressCompact | undefined {
    return this.showsProgressOverview()[String(showIdTrakt)];
  }

  getCachedShowProgress(showIdTrakt: number): ShowProgress | undefined {
    this.showProgressVersion();
    return this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showIdTrakt));
  }

  isShowProgressInvalidated(showIdTrakt: number): boolean {
    this.showProgressVersion();
    return (
      this.queryClient.getQueryState(queryKeys.showProgress(showIdTrakt))?.isInvalidated ?? false
    );
  }

  getShowProgress(show: Show): ShowProgress | undefined {
    return (
      this.getCachedShowProgress(show.ids.trakt) ?? this.getShowProgressOverview(show.ids.trakt)
    );
  }

  async syncShowsProgress(options?: StageSyncOptions): Promise<ShowsProgressOverviewMap> {
    if (options?.stage) {
      const overview = await this.showApi.fetchShowsProgressOverview();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsProgressOverview(), overview);
        invalidateStaleShowProgressDetails(this.queryClient, overview);
      });
      return overview;
    }

    const overview = await this.queryClient.query({
      ...this.showApi.showsProgressOverviewQueryOptions(),
      staleTime: 0,
    });
    invalidateStaleShowProgressDetails(this.queryClient, overview);
    return overview;
  }

  async syncShowProgress(
    showIdTrakt: number,
    options?: { force?: boolean },
  ): Promise<ShowProgress> {
    const progress = await this.queryClient.query({
      ...this.showApi.showProgressQueryOptions(showIdTrakt),
      staleTime: options?.force ? 0 : 'static',
    });

    if (options?.force) {
      const existing = getOverviewEntry(this.queryClient, showIdTrakt);
      if (existing) {
        setOverviewEntry(
          this.queryClient,
          showIdTrakt,
          mergeDetailIntoOverviewEntry(existing, progress),
        );
      }
    }

    return progress;
  }

  removeShowProgress(showIdTrakt: number): void {
    removeShowProgressFromCache(this.queryClient, showIdTrakt);
  }

  removeOrphanedProgress(activeShowIds: Iterable<number>): void {
    removeOrphanedProgressFromCache(this.queryClient, activeShowIds);
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.showsProgressOverview() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showProgresses() });
  }

  markEpisodeSeen(show: Show, episode: Episode): boolean {
    const showId = show.ids.trakt;
    const overview = getOverviewEntry(this.queryClient, showId);
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (!overview && !detail) return false;

    const advanceNeeded = Boolean(
      (detail && isNextEpisodeOrLater(detail, episode)) ||
      (overview && isNextEpisodeOrLater(overview, episode)),
    );

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      markEpisodeWatched(nextOverview, episode);
      setOverviewEntry(this.queryClient, showId, nextOverview);
    }

    if (detail) {
      this.queryClient.setQueryData<ShowProgress>(
        queryKeys.showProgress(showId),
        applyEpisodeSeenToDetail(detail, episode, new Date().toISOString()),
      );
    }

    return advanceNeeded;
  }

  unmarkEpisodeSeen(show: Show, episode: Episode): void {
    const showId = show.ids.trakt;
    const overview = getOverviewEntry(this.queryClient, showId);
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (!overview && !detail) return;

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      unmarkEpisodeWatched(nextOverview, episode);
      setOverviewEntry(this.queryClient, showId, nextOverview);
    }

    if (detail) {
      this.queryClient.setQueryData<ShowProgress>(
        queryKeys.showProgress(showId),
        applyEpisodeUnseenToDetail(detail, episode),
      );
    }
  }

  setNextEpisode(show: Show, nextEpisode: Episode | null): void {
    const showId = show.ids.trakt;
    const overview = getOverviewEntry(this.queryClient, showId);
    if (overview)
      setOverviewEntry(this.queryClient, showId, { ...overview, next_episode: nextEpisode });

    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (detail) {
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), {
        ...detail,
        next_episode: nextEpisode,
      });
    }
  }

  clearNextEpisode(show: Show): void {
    this.setNextEpisode(show, null);
  }

  markShowSeen(show: Show): void {
    const showId = show.ids.trakt;
    const now = new Date().toISOString();
    const overview = getOverviewEntry(this.queryClient, showId);
    if (overview) {
      setOverviewEntry(this.queryClient, showId, {
        ...overview,
        completed: overview.aired,
        next_episode: null,
        last_watched_at: now,
      });
    }

    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (detail) {
      this.queryClient.setQueryData<ShowProgress>(
        queryKeys.showProgress(showId),
        applyShowSeenToDetail(detail, now),
      );
    }
  }

  markSeasonSeen(show: Show, seasonNumber: number): void {
    const showId = show.ids.trakt;
    const now = new Date().toISOString();
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    const nextDetail = detail ? applySeasonSeenToDetail(detail, seasonNumber, now) : undefined;
    if (!nextDetail) return;

    this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    const overview = getOverviewEntry(this.queryClient, showId);
    if (overview) {
      setOverviewEntry(this.queryClient, showId, {
        ...overview,
        completed: nextDetail.completed,
        next_episode: nextDetail.next_episode ?? null,
        last_watched_at: now,
      });
    }
  }

  unmarkSeasonSeen(show: Show, seasonNumber: number): void {
    const showId = show.ids.trakt;
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    const nextDetail = detail ? applySeasonUnseenToDetail(detail, seasonNumber) : undefined;
    if (!nextDetail) return;

    this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    const overview = getOverviewEntry(this.queryClient, showId);
    if (overview) {
      setOverviewEntry(this.queryClient, showId, {
        ...overview,
        completed: nextDetail.completed,
        next_episode: nextDetail.next_episode ?? null,
      });
    }
  }

  reconcileAiredEntries(showsEpisodes: Record<string, EpisodeFull | undefined>): void {
    reconcileAiredProgressQueries(this.queryClient, showsEpisodes);
  }
}
