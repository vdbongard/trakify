import type { Query, QueryClient } from '@tanstack/angular-query';
import { TIER_2_GC_TIME } from '@constants';
import { toEpisodeId } from '@helper/toShowId';
import { queryKeys } from '@shared/query-keys';
import type { PersistenceTier } from '@shared/query-persistence';
import type { EpisodeFull } from '@type/trakt/episode';

export interface CachedEpisodesIndex {
  byId: Record<string, EpisodeFull | undefined>;
  byShowAndSeason: Map<number, Map<number, EpisodeFull[]>>;
}

export function collectCachedEpisodesIndex(queryClient: QueryClient): CachedEpisodesIndex {
  const byId: Record<string, EpisodeFull | undefined> = {};
  const byShowAndSeason = new Map<number, Map<number, EpisodeFull[]>>();
  for (const query of queryClient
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
      byId[toEpisodeId(showId, seasonNumber, episodeNumber)] = episode;
      let seasons = byShowAndSeason.get(showId);
      if (!seasons) {
        seasons = new Map<number, EpisodeFull[]>();
        byShowAndSeason.set(showId, seasons);
      }
      let seasonEpisodes = seasons.get(seasonNumber);
      if (!seasonEpisodes) {
        seasonEpisodes = [];
        seasons.set(seasonNumber, seasonEpisodes);
      }
      seasonEpisodes.push(episode);
    }
  }
  return { byId, byShowAndSeason };
}

export function collectCachedEpisodes(
  queryClient: QueryClient,
): Record<string, EpisodeFull | undefined> {
  return collectCachedEpisodesIndex(queryClient).byId;
}

export function setEpisodeQueryTier(
  queryClient: QueryClient,
  query: Query,
  tier: PersistenceTier,
): void {
  const gcTime = tier === 1 ? Infinity : TIER_2_GC_TIME;
  const expectedTier = tier === 1 ? 1 : undefined;
  if (query.gcTime === gcTime && query.meta?.['tier'] === expectedTier) {
    return;
  }

  const meta = tier === 1 ? { persist: true, tier: 1 } : { persist: true };
  const data = query.state.data;
  const dataUpdatedAt = query.state.dataUpdatedAt;

  if (query.getObserversCount() === 0 && data !== undefined) {
    const queryCache = queryClient.getQueryCache();
    queryCache.remove(query);
    queryCache.build(
      queryClient,
      { ...query.options, queryKey: query.queryKey, gcTime, meta },
      { ...query.state },
    );
    queryClient.setQueryData(query.queryKey, data, { updatedAt: dataUpdatedAt });
    return;
  }

  query.gcTime = gcTime;
  query.setOptions({ ...query.options, gcTime, meta });
  if (data !== undefined) {
    queryClient.setQueryData(query.queryKey, data, { updatedAt: dataUpdatedAt });
  }
}

export function removeOrphanedEpisodeQueries(
  queryClient: QueryClient,
  activeShowIds: Iterable<number>,
  watchlistShowIds: Iterable<number>,
): void {
  const activeIds = new Set(activeShowIds);
  const watchlistIds = new Set(watchlistShowIds);
  const queryCache = queryClient.getQueryCache();

  for (const query of queryCache.findAll({ queryKey: queryKeys.episodeDetails() })) {
    if (query.meta?.['tier'] !== 1) continue;
    const showId = query.queryKey[1];
    if (typeof showId !== 'number' || watchlistIds.has(showId)) continue;

    if (!activeIds.has(showId)) {
      queryCache.remove(query);
    } else {
      setEpisodeQueryTier(queryClient, query, 2);
    }
  }
}
