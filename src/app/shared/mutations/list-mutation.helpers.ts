import type { QueryClient } from '@tanstack/angular-query';
import { createOptimisticListItem } from './optimistic-list';
import { type ArrayItemSnapshot, restoreArrayItem } from '@core/query/query-cache';
import { mutationKeys, queryKeys } from '@core/query/query-keys';
import type { Show } from '@type/trakt/show';
import type { ListItem } from '@type/TraktList';
import type { AddToListResponse, RemoveFromListResponse } from '@type/TraktResponse';

export function markListsStaleIfConcurrent(client: QueryClient): void {
  if (client.isMutating({ mutationKey: mutationKeys.lists() }) > 1) {
    void client.invalidateQueries({
      queryKey: queryKeys.lists(),
      refetchType: 'none',
    });
  }
}

export async function syncListsIfSettled(
  client: QueryClient,
  error: Error | null,
  sync: () => Promise<unknown>,
): Promise<void> {
  if (client.isMutating({ mutationKey: mutationKeys.lists() }) !== 1) return;
  const isTainted = client.getQueryState(queryKeys.lists())?.isInvalidated ?? false;
  if (!error || isTainted) {
    await sync();
  }
}

export function assertNoNotFoundShows(
  responses: (AddToListResponse | RemoveFromListResponse)[],
): void {
  if (responses.some((response) => response.not_found.shows.length > 0)) {
    throw new Error('Show(s) not found');
  }
}

export function applyOptimisticListItemsChange(
  current: ListItem[] | undefined,
  added: number[],
  removed: number[],
  findShow: (showId: number) => Show | undefined,
): ListItem[] | undefined {
  if (!current) return current;
  const removedSet = new Set(removed);
  const remaining = current.filter((item) => !removedSet.has(item.show.ids.trakt));
  const existingIds = new Set(remaining.map((item) => item.show.ids.trakt));
  const additions: ListItem[] = [];
  for (const showId of added) {
    if (existingIds.has(showId)) continue;
    const show = findShow(showId);
    if (show) {
      additions.push(createOptimisticListItem(show, remaining.length + additions.length + 1));
    }
  }
  return [...remaining, ...additions];
}

export function restoreShowAcrossListSnapshots(
  client: QueryClient,
  showId: number,
  snapshots: [number, ArrayItemSnapshot<ListItem>][],
): void {
  for (const [listId, snapshot] of snapshots) {
    restoreArrayItem<ListItem>(
      client,
      queryKeys.listItems(listId),
      snapshot,
      (item) => item.show.ids.trakt === showId,
    );
  }
}

export function restoreListItemSnapshots(
  client: QueryClient,
  listId: number,
  snapshots: [number, ArrayItemSnapshot<ListItem>][],
): void {
  for (const [showId, snapshot] of snapshots) {
    restoreArrayItem<ListItem>(
      client,
      queryKeys.listItems(listId),
      snapshot,
      (item) => item.show.ids.trakt === showId,
    );
  }
}
