import type { queryKeys } from '@shared/query-keys';
import type { TmdbEpisode, TmdbSeason, TmdbShow } from '@type/Tmdb';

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
