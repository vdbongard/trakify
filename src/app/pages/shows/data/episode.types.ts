import type { queryKeys } from '@shared/query-keys';
import type { EpisodeFull } from '@type/Trakt';

export interface EpisodeQueryOptions {
  queryKey: ReturnType<typeof queryKeys.episode>;
  queryFn: () => Promise<EpisodeFull>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: (failureCount: number, error: Error) => boolean;
  meta: { persist: true; tier?: 1 };
}
