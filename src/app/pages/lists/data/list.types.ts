import type { queryKeys } from '@shared/query-keys';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';

export interface ListQueryOptions<TKey extends readonly unknown[], TData> {
  queryKey: TKey;
  queryFn: () => Promise<TData>;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

export type WatchlistQueryOptions = ListQueryOptions<
  ReturnType<typeof queryKeys.watchlist>,
  WatchlistItem[]
>;

export type ListsQueryOptions = ListQueryOptions<ReturnType<typeof queryKeys.lists>, List[]>;

export type ListItemsQueryOptions = ListQueryOptions<
  ReturnType<typeof queryKeys.listItems>,
  ListItem[]
> & {
  enabled: boolean;
};
