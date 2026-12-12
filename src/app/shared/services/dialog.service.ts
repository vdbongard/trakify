import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { injectMutation, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { AddListDialogComponent } from '../components/add-list-dialog/add-list-dialog.component';
import { ListDialogComponent } from '../components/list-dialog/list-dialog.component';
import { ListItemsDialogComponent } from '../../pages/lists/ui/list-items-dialog/list-items-dialog.component';
import { ShowService } from '../../pages/shows/data/show.service';
import { ListService } from '../../pages/lists/data/list.service';
import { SyncService } from './sync.service';
import { onError } from '@helper/error';
import { getErrorDelayMs } from '@helper/errorDelay';
import { createOptimisticList, createOptimisticListItem } from '@helper/optimisticList';
import { type ArrayItemSnapshot, restoreArrayItem, snapshotArrayItem } from '@helper/queryCache';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import { ConfirmDialogComponent } from '../components/confirm-dialog/confirm-dialog.component';
import type { ConfirmDialogData, ListItemsDialogData, ListsDialogData } from '@type/Dialog';
import { VideoDialogData } from '@type/Dialog';
import type { AddToListResponse, RemoveFromListResponse } from '@type/TraktResponse';
import type { List, ListItem } from '@type/TraktList';
import type { Show } from '@type/Trakt';
import { VideoDialogComponent } from '../components/video-dialog/video-dialog.component';
import { Video } from '@type/Tmdb';

interface AddListContext {
  hadCache: boolean;
  tempId: number;
}

interface ManageListsVariables {
  showId: number;
  added: number[];
  removed: number[];
}

interface ManageListsContext {
  snapshots: [number, ArrayItemSnapshot<ListItem>][];
}

interface ManageListItemsVariables {
  listId: number;
  added: number[];
  removed: number[];
}

interface ManageListItemsContext {
  snapshots: [number, ArrayItemSnapshot<ListItem>][];
}

@Injectable({
  providedIn: 'root',
})
export class DialogService {
  router = inject(Router);
  dialog = inject(MatDialog);
  showService = inject(ShowService);
  listService = inject(ListService);
  syncService = inject(SyncService);
  snackBar = inject(MatSnackBar);
  queryClient = inject(QueryClient);

  private readonly addListMutation = injectMutation(() => ({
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
      firstValueFrom(this.listService.addList(list)),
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
  }));

  private readonly manageListsMutation = injectMutation(() => ({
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
        ...added.map((listId) => firstValueFrom(this.listService.addShowsToList(listId, [showId]))),
        ...removed.map((listId) =>
          firstValueFrom(this.listService.removeShowsFromList(listId, [showId])),
        ),
      ]);
      this.assertNoNotFoundShows(responses);
    },
    onSuccess: (_data: void, _variables: ManageListsVariables, _onMutateResult, context): void => {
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
  }));

  private readonly manageListItemsMutation = injectMutation(() => ({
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
            additions.push(createOptimisticListItem(show, remaining.length + additions.length + 1));
          }
        }
        return [...remaining, ...additions];
      });

      return { snapshots };
    },
    mutationFn: async ({ listId, added, removed }: ManageListItemsVariables): Promise<void> => {
      const responses = await Promise.all<AddToListResponse | RemoveFromListResponse>([
        ...(added.length > 0
          ? [firstValueFrom(this.listService.addShowsToList(listId, added))]
          : []),
        ...(removed.length > 0
          ? [firstValueFrom(this.listService.removeShowsFromList(listId, removed))]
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
  }));

  private async syncListsIfSettled(client: QueryClient, error: Error | null): Promise<void> {
    if (client.isMutating({ mutationKey: mutationKeys.lists() }) !== 1) return;
    const isTainted = client.getQueryState(queryKeys.lists())?.isInvalidated ?? false;
    if (!error || isTainted) {
      await this.syncService.syncNew();
    }
  }

  async manageLists(showId: number): Promise<void> {
    try {
      const lists = this.listService.lists();
      const listsListItems =
        lists?.map((list) => this.listService.getListItems(list.ids.slug)) ?? [];
      const isListContainingShow = listsListItems.map(
        (list) => list?.some((listItem) => listItem.show.ids.trakt === showId) ?? false,
      );
      const listIds =
        (lists
          ?.map((list, i) => isListContainingShow[i] && list.ids.trakt)
          .filter(Boolean) as number[]) ?? [];

      const dialogRef = this.dialog.open<ListDialogComponent, ListsDialogData>(
        ListDialogComponent,
        {
          width: '250px',
          data: { showId, lists: lists ?? [], listIds },
        },
      );

      const result = await firstValueFrom(dialogRef.afterClosed());
      if (!result) return;
      if (result.added.length === 0 && result.removed.length === 0) return;

      await this.manageListsMutation
        .mutateAsync({ showId, added: result.added, removed: result.removed })
        .catch(() => undefined);
    } catch (error) {
      onError(error, this.snackBar);
    }
  }

  async manageListItems(list?: List): Promise<void> {
    if (!list) return;
    try {
      const listItems = this.listService.getListItems(list.ids.slug);
      const shows = this.showService.showsTranslated();
      const sortedShows = [...shows].sort((a, b) => {
        return a.title > b.title ? 1 : -1;
      });
      const dialogRef = this.dialog.open<ListItemsDialogComponent, ListItemsDialogData>(
        ListItemsDialogComponent,
        {
          width: '500px',
          data: { list, listItems, shows: sortedShows },
        },
      );

      const result: { added: number[]; removed: number[] } | undefined = await firstValueFrom(
        dialogRef.afterClosed(),
      );
      if (!result) return;
      if (result.added.length === 0 && result.removed.length === 0) return;

      await this.manageListItemsMutation
        .mutateAsync({ listId: list.ids.trakt, added: result.added, removed: result.removed })
        .catch(() => undefined);
    } catch (error) {
      onError(error, this.snackBar);
    }
  }

  async addList(): Promise<void> {
    const dialogRef = this.dialog.open<AddListDialogComponent>(AddListDialogComponent);

    try {
      const result: Partial<List> | undefined = await firstValueFrom(dialogRef.afterClosed());
      if (!result) return;

      await this.addListMutation.mutateAsync(result).catch(() => undefined);
    } catch (error) {
      onError(error, this.snackBar);
    }
  }

  confirm(confirmData: ConfirmDialogData): Promise<boolean> {
    const dialogRef = this.dialog.open<ConfirmDialogComponent>(ConfirmDialogComponent, {
      data: confirmData,
    });

    return firstValueFrom(dialogRef.afterClosed());
  }

  showTrailer(trailer: Video): void {
    this.dialog.open<VideoDialogComponent, VideoDialogData>(VideoDialogComponent, {
      width: '65rem',
      maxWidth: '100%',
      panelClass: 'video-dialog',
      data: { video: trailer },
    });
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
