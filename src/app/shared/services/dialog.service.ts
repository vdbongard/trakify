import { inject, Injectable } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { injectMutation } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { AddListDialogComponent } from '../components/add-list-dialog/add-list-dialog.component';
import { ListDialogComponent } from '../components/list-dialog/list-dialog.component';
import { ListItemsDialogComponent } from '../../pages/lists/ui/list-items-dialog/list-items-dialog.component';
import { ShowService } from '../../pages/shows/data/show.service';
import { ListService } from '../../pages/lists/data/list.service';
import { DialogApiService } from './dialog.api.service';
import { onError } from '@helper/error';
import { ConfirmDialogComponent } from '../components/confirm-dialog/confirm-dialog.component';
import type { ConfirmDialogData, ListItemsDialogData, ListsDialogData } from '@type/Dialog';
import { VideoDialogData } from '@type/Dialog';
import type { List } from '@type/TraktList';
import { VideoDialogComponent } from '../components/video-dialog/video-dialog.component';
import { Video } from '@type/Tmdb';

@Injectable({
  providedIn: 'root',
})
export class DialogService {
  dialog = inject(MatDialog);
  showService = inject(ShowService);
  listService = inject(ListService);
  snackBar = inject(MatSnackBar);
  private readonly dialogApi = inject(DialogApiService);

  private readonly addListMutation = injectMutation(() => this.dialogApi.addListMutationOptions());

  private readonly manageListsMutation = injectMutation(() =>
    this.dialogApi.manageListsMutationOptions(),
  );

  private readonly manageListItemsMutation = injectMutation(() =>
    this.dialogApi.manageListItemsMutationOptions(),
  );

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
}
