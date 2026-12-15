import type { queryKeys } from '@shared/query-keys';
import type { HistoryPlay } from '@type/Trakt';

export type PlaysQueryKey = ReturnType<typeof queryKeys.history>;

export interface PlaysQueryOptions {
  queryKey: PlaysQueryKey;
  queryFn: (context: { pageParam: number }) => Promise<HistoryPlay[]>;
  initialPageParam: number;
  getNextPageParam: (
    lastPage: HistoryPlay[],
    pages: HistoryPlay[][],
    lastPageParam: number,
  ) => number | undefined;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}
