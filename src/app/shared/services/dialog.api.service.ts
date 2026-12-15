import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { ShowService } from '../../pages/shows/data/show.service';
import { ListApiService } from '../../pages/lists/data/list.api.service';
import { SyncService } from './sync.service';
import { onError } from '@helper/error';
import { getErrorDelayMs } from '@helper/errorDelay';
import { createOptimisticList, createOptimisticListItem } from '@helper/optimisticList';
import { type ArrayItemSnapshot, restoreArrayItem, snapshotArrayItem } from '@helper/queryCache';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { AddToListResponse, RemoveFromListResponse } from '@type/TraktResponse';
import type { List, ListItem } from '@type/TraktList';
import type { Show } from '@type/Trakt';
import type {
  AddListContext,
  ManageListItemsContext,
  ManageListItemsVariables,
  ManageListsContext,
  ManageListsVariables,
} from './dialog.types';

@Injectable({
  providedIn: 'root',
})
export class DialogApiService {
  private readonly router = inject(Router);
  private readonly showService = inject(ShowService);
  private readonly listApi = inject(ListApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);

  addListMutationOptions(): KeyedMutationOptions<List, Partial<List>, AddListContext> {
    return mutationOptions<List, Error, Partial<List>, AddListContext>({
      mutationKey: mutationKeys.addList(),
      onMutate: async (list: Partial<List>, context): Promise<AddListContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.lists() });

        const existing = context.client.getQueryData<List[]>(queryKeys.lists());
        const hadCache = existing !== undefined;
        const tempId = -Date.now();
        const optimisticList = createOptimisticList(list, tempId);

        context.client.setQueryData<List[]>(queryKeys.lists(), (current) => [
          ...(current ?? []),
          optimisticList,
        ]);
        context.client.setQueryData<ListItem[]>(queryKeys.listItems(tempId), []);

        return { hadCache, tempId };
      },
      mutationFn: async (list: Partial<List>): Promise<List> =>
        firstValueFrom(this.listApi.addList(list)),
      onSuccess: (
        response: List,
        _list: Partial<List>,
        onMutateResult: AddListContext | undefined,
        context,
      ): void => {
        if (onMutateResult) {
          context.client.setQueryData<List[]>(queryKeys.lists(), (current) => {
            if (!current) return [response];
            const replaced = current.map((item) =>
              item.ids.trakt === onMutateResult.tempId ? response : item,
            );
            return replaced.some((item) => item.ids.trakt === response.ids.trakt)
              ? replaced
              : [...replaced, response];
          });
          context.client.removeQueries({
            queryKey: queryKeys.listItems(onMutateResult.tempId),
            exact: true,
          });
        }
        if (context.client.getQueryData(queryKeys.listItems(response.ids.trakt)) === undefined) {
          context.client.setQueryData<ListItem[]>(queryKeys.listItems(response.ids.trakt), []);
        }
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
      },
      onError: (
        error: Error,
        _list: Partial<List>,
        onMutateResult: AddListContext | undefined,
        context,
      ): void => {
        if (onMutateResult) {
          if (!onMutateResult.hadCache) {
            context.client.removeQueries({ queryKey: queryKeys.lists(), exact: true });
          } else {
            context.client.setQueryData<List[]>(queryKeys.lists(), (current) =>
              (current ?? []).filter((item) => item.ids.trakt !== onMutateResult.tempId),
            );
          }
          context.client.removeQueries({
            queryKey: queryKeys.listItems(onMutateResult.tempId),
            exact: true,
          });
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        response: List | undefined,
        error: Error | null,
        _list: Partial<List>,
        _onMutateResult: AddListContext | undefined,
        context,
      ): Promise<void> => {
        try {
          await this.syncListsIfSettled(context.client, error);
          if (!error && response) {
            await this.router.navigateByUrl(`/lists?slug=${response.ids.slug}`);
          }
        } catch (settleError) {
          onError(settleError, this.snackBar);
        }
      },
    });
  }

  manageListsMutationOptions(): KeyedMutationOptions<
    void,
    ManageListsVariables,
    ManageListsContext
  > {
    return mutationOptions<void, Error, ManageListsVariables, ManageListsContext>({
      mutationKey: mutationKeys.manageLists(),
      onMutate: async (
        { showId, added, removed }: ManageListsVariables,
        context,
      ): Promise<ManageListsContext> => {
        const affectedListIds = [...new Set([...added, ...removed])];
        await Promise.all(
          affectedListIds.map((listId) =>
            context.client.cancelQueries({ queryKey: queryKeys.listItems(listId) }),
          ),
        );

        const snapshots: [number, ArrayItemSnapshot<ListItem>][] = affectedListIds.map((listId) => [
          listId,
          snapshotArrayItem<ListItem>(
            context.client,
            queryKeys.listItems(listId),
            (item) => item.show.ids.trakt === showId,
          ),
        ]);

        const show =
          this.findKnownShow(showId) ??
          snapshots.find(([, snapshot]) => snapshot.item)?.[1].item?.show;

        for (const listId of removed) {
          context.client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) =>
            current?.filter((item) => item.show.ids.trakt !== showId),
          );
        }

        if (show) {
          for (const listId of added) {
            context.client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) => {
              if (!current) return current;
              if (current.some((item) => item.show.ids.trakt === showId)) return current;
              return [...current, createOptimisticListItem(show, current.length + 1)];
            });
          }
        }

        return { snapshots };
      },
      mutationFn: async ({ showId, added, removed }: ManageListsVariables): Promise<void> => {
        const responses = await Promise.all<AddToListResponse | RemoveFromListResponse>([
          ...added.map((listId) => firstValueFrom(this.listApi.addShowsToList(listId, [showId]))),
          ...removed.map((listId) =>
            firstValueFrom(this.listApi.removeShowsFromList(listId, [showId])),
          ),
        ]);
        this.assertNoNotFoundShows(responses);
      },
      onSuccess: (
        _data: void,
        _variables: ManageListsVariables,
        _onMutateResult,
        context,
      ): void => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
      },
      onError: (
        error: Error,
        { showId }: ManageListsVariables,
        onMutateResult: ManageListsContext | undefined,
        context,
      ): void => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) === 1) {
          for (const [listId, snapshot] of onMutateResult?.snapshots ?? []) {
            restoreArrayItem<ListItem>(
              context.client,
              queryKeys.listItems(listId),
              snapshot,
              (item) => item.show.ids.trakt === showId,
            );
          }
        } else {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        _variables: ManageListsVariables,
        _onMutateResult: ManageListsContext | undefined,
        context,
      ): Promise<void> => {
        try {
          await this.syncListsIfSettled(context.client, error);
        } catch (syncError) {
          onError(syncError, this.snackBar);
        }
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
      onMutate: async (
        { listId, added, removed }: ManageListItemsVariables,
        context,
      ): Promise<ManageListItemsContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.listItems(listId) });

        const affectedShowIds = [...new Set([...added, ...removed])];
        const snapshots: [number, ArrayItemSnapshot<ListItem>][] = affectedShowIds.map((showId) => [
          showId,
          snapshotArrayItem<ListItem>(
            context.client,
            queryKeys.listItems(listId),
            (item) => item.show.ids.trakt === showId,
          ),
        ]);

        context.client.setQueryData<ListItem[]>(queryKeys.listItems(listId), (current) => {
          if (!current) return current;
          const removedSet = new Set(removed);
          const remaining = current.filter((item) => !removedSet.has(item.show.ids.trakt));
          const existingIds = new Set(remaining.map((item) => item.show.ids.trakt));
          const additions: ListItem[] = [];
          for (const showId of added) {
            if (existingIds.has(showId)) continue;
            const show = this.findKnownShow(showId);
            if (show) {
              additions.push(
                createOptimisticListItem(show, remaining.length + additions.length + 1),
              );
            }
          }
          return [...remaining, ...additions];
        });

        return { snapshots };
      },
      mutationFn: async ({ listId, added, removed }: ManageListItemsVariables): Promise<void> => {
        const responses = await Promise.all<AddToListResponse | RemoveFromListResponse>([
          ...(added.length > 0 ? [firstValueFrom(this.listApi.addShowsToList(listId, added))] : []),
          ...(removed.length > 0
            ? [firstValueFrom(this.listApi.removeShowsFromList(listId, removed))]
            : []),
        ]);
        this.assertNoNotFoundShows(responses);
      },
      onSuccess: (
        _data: void,
        _variables: ManageListItemsVariables,
        _onMutateResult,
        context,
      ): void => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
      },
      onError: (
        error: Error,
        { listId }: ManageListItemsVariables,
        onMutateResult: ManageListItemsContext | undefined,
        context,
      ): void => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) === 1) {
          for (const [showId, snapshot] of onMutateResult?.snapshots ?? []) {
            restoreArrayItem<ListItem>(
              context.client,
              queryKeys.listItems(listId),
              snapshot,
              (item) => item.show.ids.trakt === showId,
            );
          }
        } else {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        _variables: ManageListItemsVariables,
        _onMutateResult: ManageListItemsContext | undefined,
        context,
      ): Promise<void> => {
        try {
          await this.syncListsIfSettled(context.client, error);
        } catch (syncError) {
          onError(syncError, this.snackBar);
        }
      },
    });
  }

  private async syncListsIfSettled(client: QueryClient, error: Error | null): Promise<void> {
    if (client.isMutating({ mutationKey: mutationKeys.lists() }) !== 1) return;
    const isTainted = client.getQueryState(queryKeys.lists())?.isInvalidated ?? false;
    if (!error || isTainted) {
      await this.syncService.syncNew();
    }
  }

  private findKnownShow(showId: number): Show | undefined {
    const shows = this.showService.shows?.() ?? this.showService.showsTranslated();
    return shows.find((show) => show.ids.trakt === showId);
  }

  private assertNoNotFoundShows(responses: (AddToListResponse | RemoveFromListResponse)[]): void {
    if (responses.some((res) => res.not_found.shows.length > 0)) {
      throw new Error('Show(s) not found');
    }
  }
}
