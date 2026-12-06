import { queryKeys } from '@shared/query-keys';
import { TIER_2_GC_TIME } from '@shared/query-persistence';

export function createShowQueryOptionsStub<TShow>(
  fetchShow: () => Promise<TShow>,
): (slug: string | undefined) => Record<string, unknown> {
  return (slug: string | undefined): Record<string, unknown> => ({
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
): (showId?: number, season?: number, episode?: number) => Record<string, unknown> {
  return (showId?: number, season?: number, episode?: number): Record<string, unknown> => ({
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
