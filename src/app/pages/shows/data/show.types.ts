import type { queryKeys } from '@shared/query-keys';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import type { Show, ShowHidden, ShowProgress, ShowWatched } from '@type/Trakt';

export interface ShowTierQueryOptions<TKey extends readonly unknown[], TData> {
  queryKey: TKey;
  queryFn: () => Promise<TData>;
  enabled?: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

export type ShowsWatchedQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsWatched>,
  ShowWatched[]
>;

export type ShowsHiddenQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsHidden>,
  ShowHidden[]
>;

export type ShowsProgressOverviewQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showsProgressOverview>,
  ShowsProgressOverviewMap
>;

export type ShowProgressQueryOptions = ShowTierQueryOptions<
  ReturnType<typeof queryKeys.showProgress>,
  ShowProgress
> & {
  enabled: boolean;
};

export interface ShowQueryOptions {
  queryKey: ReturnType<typeof queryKeys.show>;
  queryFn: () => Promise<Show>;
  enabled: boolean;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  retry: (failureCount: number, error: Error) => boolean;
  meta: { persist: true };
}
