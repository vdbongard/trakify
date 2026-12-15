import type { queryKeys } from '@shared/query-keys';
import type { Stats } from '@type/Trakt';

export interface StatsQueryOptions {
  queryKey: ReturnType<typeof queryKeys.stats>;
  queryFn: () => Promise<Stats | null>;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}
