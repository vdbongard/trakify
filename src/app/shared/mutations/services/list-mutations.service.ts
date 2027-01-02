import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@core/sync/sync.service';
import { onError } from '@core/http/error';
import { createOptimisticList } from '@shared/mutations/optimistic-list';
import { restoreArrayItem, snapshotArrayItem } from '@core/query/query-cache';
import { mutationKeys, queryKeys } from '@core/query/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { List, ListItem } from '@type/TraktList';
import { ListApiService } from '@core/data/lists/list.api.service';
import { ListService } from '@core/data/lists/list.service';
import type { AddListContext } from '@shared/mutations/list-mutation.types';
import type { RemoveListContext } from '@shared/mutations/execute.types';
import {
  markListsStaleIfConcurrent,
  syncListsIfSettled,
} from '@shared/mutations/list-mutation.helpers';

@Injectable({
  providedIn: 'root',
})
export class ListMutationsService {
  private readonly router = inject(Router);
  private readonly listService = inject(ListService);
  private readonly listApi = inject(ListApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);

  addListMutationOptions(): KeyedMutationOptions<List, Partial<List>, AddListContext> {
    return mutationOptions<List, Error, Partial<List>, AddListContext>({
      mutationKey: mutationKeys.addList(),
      onMutate: (list, context): Promise<AddListContext> =>
        this.onAddListMutate(list, context.client),
      mutationFn: async (list): Promise<List> => firstValueFrom(this.listApi.addList(list)),
      onSuccess: (response, _list, onMutateResult, context): void =>
        this.onAddListSuccess(response, onMutateResult, context.client),
      onError: (error, _list, onMutateResult, context): void => {
        this.rollbackAddList(onMutateResult, context.client);
        onError(error, this.snackBar);
      },
      onSettled: async (response, error, _list, _onMutateResult, context): Promise<void> => {
        try {
          await syncListsIfSettled(context.client, error, () => this.syncService.syncNew());
          if (!error && response) {
            await this.router.navigateByUrl(`/lists?slug=${response.ids.slug}`);
          }
        } catch (settleError) {
          onError(settleError, this.snackBar);
        }
      },
    });
  }

  removeListMutationOptions(): KeyedMutationOptions<void, string, RemoveListContext> {
    return mutationOptions<void, Error, string, RemoveListContext>({
      mutationKey: mutationKeys.removeList(),
      onMutate: (listSlug, context): Promise<RemoveListContext> =>
        this.onRemoveListMutate(listSlug, context.client),
      mutationFn: async (listSlug): Promise<void> => {
        await firstValueFrom(this.listApi.removeList({ ids: { slug: listSlug } } as List));
      },
      onSuccess: (_data, _listSlug, _onMutateResult, context): void => {
        markListsStaleIfConcurrent(context.client);
      },
      onError: (error, listSlug, onMutateResult, context): void => {
        this.rollbackRemoveList(listSlug, onMutateResult, context.client);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, error, _listSlug, _onMutateResult, context): Promise<void> => {
        try {
          await syncListsIfSettled(context.client, error, () => this.listService.syncLists());
        } catch (syncError) {
          onError(syncError, this.snackBar);
        }
      },
    });
  }

  private async onAddListMutate(list: Partial<List>, client: QueryClient): Promise<AddListContext> {
    await client.cancelQueries({ queryKey: queryKeys.lists() });

    const existing = client.getQueryData<List[]>(queryKeys.lists());
    const hadCache = existing !== undefined;
    const tmpId = -Date.now();
    const optimisticList = createOptimisticList(list, tmpId);

    client.setQueryData<List[]>(queryKeys.lists(), (current) => [
      ...(current ?? []),
      optimisticList,
    ]);
    client.setQueryData<ListItem[]>(queryKeys.listItems(tmpId), []);

    return { hadCache, tmpId };
  }

  private onAddListSuccess(
    response: List,
    onMutateResult: AddListContext | undefined,
    client: QueryClient,
  ): void {
    if (onMutateResult) {
      client.setQueryData<List[]>(queryKeys.lists(), (current) => {
        if (!current) return [response];
        const replaced = current.map((item) =>
          item.ids.trakt === onMutateResult.tmpId ? response : item,
        );
        return replaced.some((item) => item.ids.trakt === response.ids.trakt)
          ? replaced
          : [...replaced, response];
      });
      client.removeQueries({
        queryKey: queryKeys.listItems(onMutateResult.tmpId),
        exact: true,
      });
    }
    if (client.getQueryData(queryKeys.listItems(response.ids.trakt)) === undefined) {
      client.setQueryData<ListItem[]>(queryKeys.listItems(response.ids.trakt), []);
    }
    markListsStaleIfConcurrent(client);
  }

  private rollbackAddList(onMutateResult: AddListContext | undefined, client: QueryClient): void {
    if (!onMutateResult) return;
    if (!onMutateResult.hadCache) {
      client.removeQueries({ queryKey: queryKeys.lists(), exact: true });
    } else {
      client.setQueryData<List[]>(queryKeys.lists(), (current) =>
        (current ?? []).filter((item) => item.ids.trakt !== onMutateResult.tmpId),
      );
    }
    client.removeQueries({
      queryKey: queryKeys.listItems(onMutateResult.tmpId),
      exact: true,
    });
  }

  private async onRemoveListMutate(
    listSlug: string,
    client: QueryClient,
  ): Promise<RemoveListContext> {
    await client.cancelQueries({ queryKey: queryKeys.lists() });

    const previousList = snapshotArrayItem<List>(
      client,
      queryKeys.lists(),
      (list) => list.ids.slug === listSlug,
    );
    const removedListId = previousList.item?.ids.trakt;
    if (removedListId != null) {
      await client.cancelQueries({ queryKey: queryKeys.listItems(removedListId) });
    }
    const previousListItems =
      removedListId != null
        ? client.getQueryData<ListItem[]>(queryKeys.listItems(removedListId))
        : undefined;

    const existingLists = client.getQueryData<List[]>(queryKeys.lists());
    if (existingLists) {
      client.setQueryData<List[]>(
        queryKeys.lists(),
        existingLists.filter((list) => list.ids.slug !== listSlug),
      );
    }
    if (removedListId != null) {
      client.removeQueries({
        queryKey: queryKeys.listItems(removedListId),
        exact: true,
      });
    }
    return { previousList, removedListId, previousListItems };
  }

  private rollbackRemoveList(
    listSlug: string,
    onMutateResult: RemoveListContext | undefined,
    client: QueryClient,
  ): void {
    restoreArrayItem<List>(
      client,
      queryKeys.lists(),
      onMutateResult?.previousList,
      (list) => list.ids.slug === listSlug,
    );
    if (onMutateResult?.removedListId != null && onMutateResult.previousListItems !== undefined) {
      client.setQueryData<ListItem[]>(
        queryKeys.listItems(onMutateResult.removedListId),
        onMutateResult.previousListItems,
      );
    }
  }
}
