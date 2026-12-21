import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { ListService } from '../../lists/data/list.service';
import { TranslationService } from './translation.service';
import { ShowApiService } from './show.api.service';
import {
  SYNTHETIC_EPISODE_TRAKT_ID,
  TIER_1_QUERY_DEFAULTS,
  TIER_2_QUERY_DEFAULTS,
} from '@constants';
import { queryKeyPrefixes, queryKeys } from '@shared/query-keys';
import type { StageSyncOptions } from '@type/Sync';
import { markEpisodeWatched, unmarkEpisodeWatched } from '@helper/episodes';
import { hasProgressSummaryChanged, isNextEpisodeOrLater } from '@helper/shows';
import { sum } from '@helper/sum';
import { isFuture } from 'date-fns';
import { LocalStorage } from '@type/Enum';
import type { Episode, EpisodeFull, EpisodeProgress, SeasonProgress } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show, ShowHidden, ShowWatched } from '@type/trakt/show';
import { createLocalStorageArraySignal } from '@helper/localStorageSignal';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';

@Injectable({
  providedIn: 'root',
})
export class ShowService {
  private readonly queryClient = inject(QueryClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly showApi = inject(ShowApiService);
  listService = inject(ListService);
  translationService = inject(TranslationService);

  activeShow = signal<Show | undefined>(undefined);
  favorites = createLocalStorageArraySignal<number>(LocalStorage.FAVORITES);
  private readonly showsWatchedVersion = signal(0);
  private readonly showsHiddenVersion = signal(0);
  private readonly showsProgressOverviewVersion = signal(0);
  private readonly showProgressVersion = signal(0);

  readonly showsWatched = computed<ShowWatched[]>(() => {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) ?? [];
  });

  readonly showsHidden = computed<ShowHidden[]>(() => {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) ?? [];
  });

  readonly showsProgressOverview = computed<ShowsProgressOverviewMap>(() => {
    this.showsProgressOverviewVersion();
    return (
      this.queryClient.getQueryData<ShowsProgressOverviewMap>(queryKeys.showsProgressOverview()) ??
      {}
    );
  });

  showsWatchedTranslated = computed(() =>
    this.showsWatched().map((showWatched) => ({
      ...showWatched,
      show: this.translationService.translateShow(showWatched.show),
    })),
  );

  shows = computed(() => [
    ...this.showsWatched().map((showWatched) => showWatched.show),
    ...this.listService.watchlist().map((watchlistItem) => watchlistItem.show),
  ]);

  showsTranslated = computed(() =>
    this.shows().map((show) => this.translationService.translateShow(show)),
  );

  constructor() {
    this.registerQueryDefaults();

    const unsubscribe = this.queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== 'updated' &&
        event.type !== 'removed' &&
        !(event.type === 'added' && event.query.state.data !== undefined)
      ) {
        return;
      }

      const key = event.query.queryKey[0];
      if (key === queryKeyPrefixes.showsWatched) {
        this.showsWatchedVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.showsHidden) {
        this.showsHiddenVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.showsProgressOverview) {
        this.showsProgressOverviewVersion.update((version) => version + 1);
      } else if (key === queryKeyPrefixes.showProgress) {
        this.showProgressVersion.update((version) => version + 1);
      }
    });
    this.destroyRef.onDestroy(unsubscribe);
  }

  hasShowsWatchedCache(): boolean {
    this.showsWatchedVersion();
    return this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched()) !== undefined;
  }

  hasShowsHiddenCache(): boolean {
    this.showsHiddenVersion();
    return this.queryClient.getQueryData<ShowHidden[]>(queryKeys.showsHidden()) !== undefined;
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

  async syncShowsWatched(options?: StageSyncOptions): Promise<ShowWatched[]> {
    if (options?.stage) {
      const showsWatched = await this.showApi.fetchShowsWatched();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsWatched(), showsWatched);
      });
      return showsWatched;
    }

    return this.queryClient.query({
      ...this.showApi.showsWatchedQueryOptions(),
      staleTime: 0,
    });
  }

  async syncShowsHidden(options?: StageSyncOptions): Promise<ShowHidden[]> {
    if (options?.stage) {
      const showsHidden = await this.showApi.fetchShowsHidden();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsHidden(), showsHidden);
      });
      return showsHidden;
    }

    return this.queryClient.query({
      ...this.showApi.showsHiddenQueryOptions(),
      staleTime: 0,
    });
  }

  async syncShowsProgress(options?: StageSyncOptions): Promise<ShowsProgressOverviewMap> {
    if (options?.stage) {
      const overview = await this.showApi.fetchShowsProgressOverview();
      options.stage(() => {
        this.queryClient.setQueryData(queryKeys.showsProgressOverview(), overview);
        this.invalidateStaleShowProgressDetails(overview);
      });
      return overview;
    }

    const overview = await this.queryClient.query({
      ...this.showApi.showsProgressOverviewQueryOptions(),
      staleTime: 0,
    });
    this.invalidateStaleShowProgressDetails(overview);
    return overview;
  }

  async syncShowProgress(
    showIdTrakt: number,
    options?: { force?: boolean },
  ): Promise<ShowProgress> {
    const queryOptions = this.showApi.showProgressQueryOptions(showIdTrakt);
    const progress = await this.queryClient.query({
      ...queryOptions,
      staleTime: options?.force ? 0 : 'static',
    });

    if (options?.force) {
      this.syncOverviewEntryFromDetail(showIdTrakt, progress);
    }

    return progress;
  }

  fetchShow(showId: number | string): Promise<Show> {
    return this.queryClient.query({
      ...this.showApi.showQueryOptions(String(showId)),
      staleTime: 'static',
    });
  }

  clearShowDetailCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.shows() });
  }

  isFavorite(show: Show): boolean {
    return this.favorites.signal().includes(show.ids.trakt);
  }

  isHidden(show: Show): boolean {
    return this.showsHidden().some((showHidden) => showHidden.show.ids.trakt === show.ids.trakt);
  }

  addFavorite(show: Show): void {
    const favorites = this.favorites.signal();
    if (favorites.includes(show.ids.trakt)) return;
    this.favorites.signal.set([...favorites, show.ids.trakt]);
    this.favorites.sync();
  }

  removeFavorite(show: Show): void {
    const favorites = this.favorites.signal();
    if (!favorites.includes(show.ids.trakt)) return;
    this.favorites.signal.set(favorites.filter((favorite) => favorite !== show.ids.trakt));
    this.favorites.sync();
  }

  searchForAddedShows(query: string): Show[] {
    const queryLowerCase = query.toLowerCase();
    const showsSearched = this.showsTranslated().filter((show) =>
      show.title.toLowerCase().includes(queryLowerCase),
    );
    showsSearched.sort((a, b) =>
      a.title.toLowerCase().startsWith(queryLowerCase) &&
      !b.title.toLowerCase().startsWith(queryLowerCase)
        ? -1
        : 1,
    );
    return showsSearched;
  }

  removeShowProgress(showIdTrakt: number): void {
    const key = String(showIdTrakt);
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    );
    if (overview && key in overview) {
      console.debug('removing show progress overview:', showIdTrakt, overview[key]);
      const nextOverview: ShowsProgressOverviewMap = { ...overview };
      delete nextOverview[key];
      this.queryClient.setQueryData<ShowsProgressOverviewMap>(
        queryKeys.showsProgressOverview(),
        nextOverview,
      );
    }

    this.queryClient.removeQueries({ queryKey: queryKeys.showProgress(showIdTrakt) });
  }

  removeOrphanedProgress(activeShowIds: Iterable<number>): void {
    const activeIds = new Set(activeShowIds);

    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    );
    if (overview) {
      let isChanged = false;
      const nextOverview: ShowsProgressOverviewMap = {};
      for (const [showIdString, progress] of Object.entries(overview)) {
        const showId = Number(showIdString);
        if (progress && activeIds.has(showId)) {
          nextOverview[showIdString] = progress;
        } else {
          isChanged = true;
        }
      }
      if (isChanged) {
        this.queryClient.setQueryData<ShowsProgressOverviewMap>(
          queryKeys.showsProgressOverview(),
          nextOverview,
        );
      }
    }

    this.queryClient.removeQueries({
      queryKey: queryKeys.showProgresses(),
      predicate: (query) => {
        const showId = query.queryKey[1];
        return typeof showId === 'number' && !activeIds.has(showId);
      },
    });
  }

  clearCache(): void {
    this.queryClient.removeQueries({ queryKey: queryKeys.showsWatched() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showsHidden() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showsProgressOverview() });
    this.queryClient.removeQueries({ queryKey: queryKeys.showProgresses() });
    this.clearShowDetailCache();
  }

  getShowWatchedIndex(show: Show): number {
    return this.showsWatched().findIndex(
      (showWatched) => showWatched.show.ids.trakt === show.ids.trakt,
    );
  }

  moveShowWatchedToFront(showWatchedIndex: number): void {
    const current = this.showsWatched();
    if (showWatchedIndex <= 0 || showWatchedIndex >= current.length) return;
    const reordered = [...current];
    const [moved] = reordered.splice(showWatchedIndex, 1);
    reordered.unshift(moved);
    this.updateShowsWatched(reordered);
  }

  updateShowsWatched(showsWatched: ShowWatched[]): void {
    this.queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), [...showsWatched]);
  }

  removeShowWatched(show: Show): void {
    const current = this.showsWatched();
    const showWatchedIndex = current.findIndex(
      (showWatched) => showWatched.show.ids.trakt === show.ids.trakt,
    );
    if (showWatchedIndex === -1) return;

    console.debug('removing show watched:', show.ids.trakt, current[showWatchedIndex]);
    const next = [...current];
    next.splice(showWatchedIndex, 1);
    this.updateShowsWatched(next);
  }

  updateShowsHidden(showsHidden: ShowHidden[]): void {
    this.queryClient.setQueryData<ShowHidden[]>(queryKeys.showsHidden(), [...showsHidden]);
  }

  markEpisodeSeen(show: Show, episode: Episode): boolean {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));

    if (!overview && !detail) return false;

    const advanceNeeded = Boolean(
      (detail && isNextEpisodeOrLater(detail, episode)) ||
      (overview && isNextEpisodeOrLater(overview, episode)),
    );

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      markEpisodeWatched(nextOverview, episode);
      this.setShowProgressOverviewEntry(showId, nextOverview);
    }

    if (detail) {
      const now = new Date().toISOString();
      const nextDetail: ShowProgress = {
        ...detail,
        ...(detail.seasons
          ? {
              seasons: detail.seasons.map((season) => {
                if (season.number !== episode.season) return season;
                const completed = season.completed + 1;
                const aired = Math.max(season.aired, completed);
                const hasEpisode = season.episodes.some((e) => e.number === episode.number);
                const episodes = hasEpisode
                  ? season.episodes.map((e) =>
                      e.number === episode.number
                        ? { ...e, completed: true, last_watched_at: now }
                        : e,
                    )
                  : [
                      ...season.episodes,
                      { number: episode.number, completed: true, last_watched_at: now },
                    ];
                return { ...season, completed, aired, episodes };
              }),
            }
          : {}),
      };
      markEpisodeWatched(nextDetail, episode);
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    }

    return advanceNeeded;
  }

  unmarkEpisodeSeen(show: Show, episode: Episode): void {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));

    if (!overview && !detail) return;

    if (overview) {
      const nextOverview: ShowProgressCompact = { ...overview };
      unmarkEpisodeWatched(nextOverview, episode);
      this.setShowProgressOverviewEntry(showId, nextOverview);
    }

    if (detail) {
      const nextDetail: ShowProgress = {
        ...detail,
        ...(detail.seasons
          ? {
              seasons: detail.seasons.map((season) => {
                if (season.number !== episode.season) return season;
                return {
                  ...season,
                  completed: Math.max(season.completed - 1, 0),
                  episodes: season.episodes.map((e) =>
                    e.number === episode.number ? { ...e, completed: false } : e,
                  ),
                };
              }),
            }
          : {}),
      };
      unmarkEpisodeWatched(nextDetail, episode);
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    }
  }

  setNextEpisode(show: Show, nextEpisode: Episode | null): void {
    const showId = show.ids.trakt;
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    if (overview) {
      this.setShowProgressOverviewEntry(showId, { ...overview, next_episode: nextEpisode });
    }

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

  markShowWatched(show: Show): void {
    const current = this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched());
    if (!current) return;
    const now = new Date().toISOString();
    const index = current.findIndex((item) => item.show.ids.trakt === show.ids.trakt);
    if (index !== -1) {
      const existing = current[index];
      const next = [...current];
      next.splice(index, 1);
      next.unshift({ ...existing, last_watched_at: now, last_updated_at: now });
      this.updateShowsWatched(next);
      return;
    }
    this.updateShowsWatched([
      {
        show,
        last_watched_at: now,
        last_updated_at: now,
        plays: 1,
        reset_at: null,
        seasons: [],
      },
      ...current,
    ]);
  }

  markShowSeen(show: Show): void {
    const showId = show.ids.trakt;
    const now = new Date().toISOString();
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];
    if (overview) {
      this.setShowProgressOverviewEntry(showId, {
        ...overview,
        completed: overview.aired,
        next_episode: null,
        last_watched_at: now,
      });
    }

    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    if (detail) {
      const nextDetail: ShowProgress = {
        ...detail,
        completed: detail.aired,
        next_episode: null,
        last_watched_at: now,
        ...(detail.seasons
          ? {
              seasons: detail.seasons.map((season) =>
                season.number === 0 ? season : this.completeSeasonProgress(season, now),
              ),
            }
          : {}),
      };
      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);
    }
  }

  markSeasonSeen(show: Show, seasonNumber: number): void {
    const showId = show.ids.trakt;
    const now = new Date().toISOString();
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];

    if (!detail?.seasons) return;
    const targetSeason = detail.seasons.find((s) => s.number === seasonNumber);
    if (!targetSeason) return;

    const delta = seasonNumber === 0 ? 0 : Math.max(targetSeason.aired - targetSeason.completed, 0);
    const nextSeasons = detail.seasons.map((season) =>
      season.number !== seasonNumber ? season : this.completeSeasonProgress(season, now),
    );

    const nextCompleted =
      seasonNumber === 0 ? detail.completed : Math.min(detail.aired, detail.completed + delta);

    let nextEpisode = detail.next_episode ?? null;
    if (nextEpisode?.season === seasonNumber) {
      nextEpisode = this.findNextUnwatchedEpisode(nextSeasons, seasonNumber);
    }

    const nextDetail: ShowProgress = {
      ...detail,
      completed: nextCompleted,
      next_episode: nextEpisode,
      last_watched_at: now,
      seasons: nextSeasons,
    };
    this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);

    if (overview) {
      this.setShowProgressOverviewEntry(showId, {
        ...overview,
        completed: nextCompleted,
        next_episode: nextEpisode,
        last_watched_at: now,
      });
    }
  }

  unmarkSeasonSeen(show: Show, seasonNumber: number): void {
    const showId = show.ids.trakt;
    const detail = this.queryClient.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    const overview = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showId)];

    if (!detail?.seasons) return;
    const targetSeason = detail.seasons.find((s) => s.number === seasonNumber);
    if (!targetSeason) return;

    const delta = seasonNumber === 0 ? 0 : targetSeason.completed;
    const nextSeasons = detail.seasons.map((season) => {
      if (season.number !== seasonNumber) return season;
      return {
        ...season,
        completed: 0,
        episodes: season.episodes.map((ep) => ({
          ...ep,
          completed: false,
          last_watched_at: null,
        })),
      };
    });

    const nextCompleted = Math.max(detail.completed - delta, 0);
    let nextEpisode = detail.next_episode ?? null;
    if (
      seasonNumber !== 0 &&
      targetSeason.episodes.length > 0 &&
      (!nextEpisode || seasonNumber < nextEpisode.season)
    ) {
      nextEpisode = {
        ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
        season: seasonNumber,
        number: targetSeason.episodes[0].number,
        title: null,
      };
    }

    const nextDetail: ShowProgress = {
      ...detail,
      completed: nextCompleted,
      next_episode: nextEpisode,
      seasons: nextSeasons,
    };
    this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), nextDetail);

    if (overview) {
      this.setShowProgressOverviewEntry(showId, {
        ...overview,
        completed: nextCompleted,
        next_episode: nextEpisode,
      });
    }
  }

  reconcileAiredEntries(showsEpisodes: Record<string, EpisodeFull | undefined>): void {
    const detailQueries = this.queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.showProgresses() });

    for (const query of detailQueries) {
      const showId = query.queryKey[1];
      if (typeof showId !== 'number') continue;
      const showProgress = query.state.data as ShowProgress | undefined;
      if (!showProgress) continue;

      const nextEpisode = Object.entries(showsEpisodes).find(([episodeId]) =>
        episodeId.startsWith(`${showId}-`),
      );
      if (!nextEpisode?.[1]?.first_aired || isFuture(new Date(nextEpisode[1].first_aired))) {
        continue;
      }

      const episodeData = nextEpisode[1];
      const existingSeasons = showProgress.seasons ?? [];
      const existingSeason = existingSeasons.find((season) => season.number === episodeData.season);
      const existingEpisode = existingSeason?.episodes.find(
        (episode) => episode.number === episodeData.number,
      );
      if (existingEpisode) continue;

      const episodeProgressNew: EpisodeProgress = {
        number: episodeData.number,
        completed: false,
        last_watched_at: null,
      };

      const nextSeasons: SeasonProgress[] = existingSeason
        ? existingSeasons.map((season) => {
            if (season.number !== episodeData.season) return season;
            const episodes = [...season.episodes, episodeProgressNew];
            return {
              ...season,
              episodes,
              aired: Math.max(season.aired, episodes.length),
            };
          })
        : [
            ...existingSeasons,
            {
              aired: 1,
              completed: 0,
              episodes: [episodeProgressNew],
              number: episodeData.season,
              title: null,
            },
          ];

      const nextAired = sum(
        nextSeasons.filter((season) => season.number !== 0).map((season) => season.aired),
      );
      const updatedProgress: ShowProgress = {
        ...showProgress,
        seasons: nextSeasons,
        aired: Math.max(showProgress.aired, nextAired),
      };

      this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), updatedProgress);

      const overviewEntry = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
        queryKeys.showsProgressOverview(),
      )?.[String(showId)];
      if (overviewEntry && updatedProgress.aired > overviewEntry.aired) {
        this.setShowProgressOverviewEntry(showId, {
          ...overviewEntry,
          aired: updatedProgress.aired,
        });
      }
    }
  }

  private registerQueryDefaults(): void {
    this.queryClient.setQueryDefaults(queryKeys.showsWatched(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showsHidden(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showsProgressOverview(), TIER_1_QUERY_DEFAULTS);
    this.queryClient.setQueryDefaults(queryKeys.showProgresses(), TIER_2_QUERY_DEFAULTS);
  }

  private invalidateStaleShowProgressDetails(overview: ShowsProgressOverviewMap): void {
    const detailQueries = this.queryClient
      .getQueryCache()
      .findAll({ queryKey: queryKeys.showProgresses() });

    for (const query of detailQueries) {
      const showId = query.queryKey[1];
      if (typeof showId !== 'number') continue;
      const detail = query.state.data as ShowProgress | undefined;
      if (!detail) continue;

      if (hasProgressSummaryChanged(overview[String(showId)], detail)) {
        void this.queryClient.invalidateQueries({ queryKey: queryKeys.showProgress(showId) });
      }
    }
  }

  private setShowProgressOverviewEntry(showIdTrakt: number, entry: ShowProgressCompact): void {
    this.queryClient.setQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
      (current) => ({
        ...current,
        [String(showIdTrakt)]: entry,
      }),
    );
  }

  private syncOverviewEntryFromDetail(showIdTrakt: number, detail: ShowProgress): void {
    const existing = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    )?.[String(showIdTrakt)];
    if (!existing) return;

    this.setShowProgressOverviewEntry(showIdTrakt, {
      ...existing,
      aired: detail.aired,
      completed: detail.completed,
      last_episode: detail.last_episode,
      last_watched_at: detail.last_watched_at ?? null,
      next_episode: detail.next_episode ?? null,
    });
  }

  private completeSeasonProgress(season: SeasonProgress, now: string): SeasonProgress {
    return {
      ...season,
      completed: Math.max(season.aired, season.episodes.length),
      episodes: season.episodes.map((ep) => ({
        ...ep,
        completed: true,
        last_watched_at: ep.last_watched_at ?? now,
      })),
    };
  }

  private findNextUnwatchedEpisode(
    seasons: SeasonProgress[],
    afterSeasonNumber: number,
  ): Episode | null {
    for (const season of seasons) {
      if (season.number === 0 || season.number <= afterSeasonNumber) continue;
      const unwatched = season.episodes.find((ep) => !ep.completed);
      if (unwatched) {
        return {
          ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
          season: season.number,
          number: unwatched.number,
          title: null,
        };
      }
    }
    return null;
  }
}
