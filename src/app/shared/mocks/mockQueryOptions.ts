import { queryOptions } from '@tanstack/angular-query';
import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@shared/query-persistence';
import type { TaggedQueryOptions } from '@type/Query';

export function createShowQueryOptionsStub<TShow>(
  fetchShow: () => Promise<TShow>,
): (slug: string | undefined) => TaggedQueryOptions<TShow, ReturnType<typeof queryKeys.show>> {
  return (slug: string | undefined): TaggedQueryOptions<TShow, ReturnType<typeof queryKeys.show>> =>
    queryOptions({
      queryKey: queryKeys.show(slug ?? ''),
      queryFn: fetchShow,
      enabled: Boolean(slug?.trim()),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: (): boolean => false,
      meta: { persist: true },
    });
}

export function createEpisodeQueryOptionsStub<TEpisode>(
  fetchEpisode: (showId: number, season: number, episode: number) => Promise<TEpisode>,
): (
  showId?: number,
  season?: number,
  episode?: number,
) => TaggedQueryOptions<TEpisode, ReturnType<typeof queryKeys.episode>> {
  return (
    showId?: number,
    season?: number,
    episode?: number,
  ): TaggedQueryOptions<TEpisode, ReturnType<typeof queryKeys.episode>> =>
    queryOptions({
      queryKey: queryKeys.episode(showId, season, episode),
      queryFn: (): Promise<TEpisode> => fetchEpisode(showId!, season!, episode!),
      enabled:
        showId != null &&
        season != null &&
        !Number.isNaN(season) &&
        episode != null &&
        !Number.isNaN(episode),
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: (): boolean => false,
      meta: { persist: true },
    });
}
