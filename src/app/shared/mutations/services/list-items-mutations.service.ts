import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@core/sync/sync.service';
import { onError } from '@core/http/error';
import { getErrorDelayMs } from '@shared/mutations/error-delay';
import { createOptimisticListItem } from '@shared/mutations/optimistic-list';
import { type ArrayItemSnapshot, snapshotArrayItem } from '@core/query/query-cache';
import { mutationKeys, queryKeys } from '@core/query/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Show } from '@type/trakt/show';
import type { ListItem } from '@type/TraktList';
import type { AddToListResponse, RemoveFromListResponse } from '@type/TraktResponse';
import { ListApiService } from '@core/data/lists/list.api.service';
import { ShowService } from '@core/data/shows/show.service';
import type {
  ManageListItemsContext,
  ManageListItemsVariables,
  ManageListsContext,
  ManageListsVariables,
} from '@shared/mutations/list-mutation.types';
import {
  applyOptimisticListItemsChange,
  assertNoNotFoundShows,
  markListsStaleIfConcurrent,
  restoreListItemSnapshots,
  restoreShowAcrossListSnapshots,
  syncListsIfSettled,
} from '@shared/mutations/list-mutation.helpers';

@Injectable({
  providedIn: 'root',
})
export class ListItemsMutationsService {
  private readonly showService = inject(ShowService);
  private readonly listApi = inject(ListApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);

  manageListsMutationOptions(): KeyedMutationOptions<
    void,
    ManageListsVariables,
    ManageListsContext
  > {
    return mutationOptions<void, Error, ManageListsVariables, ManageListsContext>({
      mutationKey: mutationKeys.manageLists(),
      onMutate: (variables, context): Promise<ManageListsContext> =>
        this.onManageListsMutate(variables, context.client),
      mutationFn: async ({ showId, added, removed }): Promise<void> => {
        const responses = await Promise.all<AddToListResponse | RemoveFromListResponse>([
          ...added.map((listId) => firstValueFrom(this.listApi.addShowsToList(listId, [showId]))),
          ...removed.map((listId) =>
            firstValueFrom(this.listApi.removeShowsFromList(listId, [showId])),
          ),
        ]);
        assertNoNotFoundShows(responses);
      },
      onSuccess: (_data, _variables, _onMutateResult, context): void => {
        markListsStaleIfConcurrent(context.client);
      },
      onError: (error, { showId }, onMutateResult, context): void => {
        this.handleListItemsError(context.client, error, () =>
          restoreShowAcrossListSnapshots(context.client, showId, onMutateResult?.snapshots ?? []),
        );
      },
      onSettled: async (_data, error, _variables, _onMutateResult, context): Promise<void> => {
        await this.settleListSync(context.client, error);
      },
    });
  }

  manageListItemsMutationOptions(): KeyedMutationOptions<
    void,
    ManageListItemsVariables,
    ManageListItemsContext
  > {
    return mutationOptions<void, Error, ManageListItemsVariables, ManageListItemsContext>({
      mutationKey: mutationKeys.manageListItems(),
      retry: (failureCount: number, error: Error): boolean =>
        failureCount < 1 && error instanceof HttpErrorResponse && error.status === 429,
      retryDelay: (_attempt: number, error: Error): number => getErrorDelayMs(error),
      onMutate: (variables, context): Promise<ManageListItemsContext> =>
        this.onManageListItemsMutate(variables, context.client),
      mutationFn: async ({ listId, added, removed }): Promise<void> => {
        const responses = await Promise.all<AddToListResponse | RemoveFromListResponse>([
          ...(added.length > 0 ? [firstValueFrom(this.listApi.addShowsToList(listId, added))] : []),
          ...(removed.length > 0
            ? [firstValueFrom(this.listApi.removeShowsFromList(listId, removed))]
            : []),
        ]);
        assertNoNotFoundShows(responses);
      },
      onSuccess: (_data, _variables, _onMutateResult, context): void => {
        markListsStaleIfConcurrent(context.client);
      },
      onError: (error, { listId }, onMutateResult, context): void => {
        this.handleListItemsError(context.client, error, () =>
          restoreListItemSnapshots(context.client, listId, onMutateResult?.snapshots ?? []),
        );
      },
      onSettled: async (_data, error, _variables, _onMutateResult, context): Promise<void> => {
        await this.settleListSync(context.client, error);
      },
    });
  }

  private async onManageListsMutate(
    { showId, added, removed }: ManageListsVariables,
    client: QueryClient,
  ): Promise<ManageListsContext> {
    const affectedListIds = [...new Set([...added, ...removed])];
    await Promise.all(
      affectedListIds.map((listId) =>
        client.cancelQueries({ queryKey: queryKeys.listItems(listId) }),
      ),
    );

    const snapshots: [number, ArrayItemSnapshot<ListItem>][] = affectedListIds.map((listId) => [
      listId,
      snapshotArrayItem<ListItem>(
        client,
        queryKeys.listItems(listId),
        (item) => item.show.ids.trakt === showId,
      ),
    ]);

    const show =
      this.findKnownShow(showId) ?? snapshots.find(([, snapshot]) => snapshot.item)?.[1].item?.show;

    for (const listId of removed) {
      client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) =>
        current?.filter((item) => item.show.ids.trakt !== showId),
      );
    }

    if (show) {
      for (const listId of added) {
        client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) => {
          if (!current) return current;
          if (current.some((item) => item.show.ids.trakt === showId)) return current;
          return [...current, createOptimisticListItem(show, current.length + 1)];
        });
      }
    }

    return { snapshots };
  }

  private async onManageListItemsMutate(
    { listId, added, removed }: ManageListItemsVariables,
    client: QueryClient,
  ): Promise<ManageListItemsContext> {
    await client.cancelQueries({ queryKey: queryKeys.listItems(listId) });

    const affectedShowIds = [...new Set([...added, ...removed])];
    const snapshots: [number, ArrayItemSnapshot<ListItem>][] = affectedShowIds.map((showId) => [
      showId,
      snapshotArrayItem<ListItem>(
        client,
        queryKeys.listItems(listId),
        (item) => item.show.ids.trakt === showId,
      ),
    ]);

    client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) =>
      applyOptimisticListItemsChange(current, added, removed, (showId) =>
        this.findKnownShow(showId),
      ),
    );

    return { snapshots };
  }

  private handleListItemsError(
    client: QueryClient,
    error: Error,
    restoreSnapshots: () => void,
  ): void {
    if (client.isMutating({ mutationKey: mutationKeys.lists() }) === 1) {
      restoreSnapshots();
    } else {
      void client.invalidateQueries({
        queryKey: queryKeys.lists(),
        refetchType: 'none',
      });
    }
    onError(error, this.snackBar);
  }

  private async settleListSync(client: QueryClient, error: Error | null): Promise<void> {
    try {
      await syncListsIfSettled(client, error, () => this.syncService.syncNew());
    } catch (syncError) {
      onError(syncError, this.snackBar);
    }
  }

  private findKnownShow(showId: number): Show | undefined {
    const shows = this.showService.shows?.() ?? this.showService.showsTranslated();
    return shows.find((show) => show.ids.trakt === showId);
  }
}
