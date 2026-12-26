import { inject, Injectable } from '@angular/core';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { injectMutation } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { ShowService } from '../../pages/shows/data/show.service';
import { ListService } from '../../pages/lists/data/list.service';
import { ListItemsMutationsService } from '@services/mutations/list-items-mutations.service';
import { ListMutationsService } from '@services/mutations/list-mutations.service';
import { ViewTransitionService } from '@services/view-transition.service';
import { onError } from '@helper/error';
import type { ConfirmDialogData, ListItemsDialogData, ListsDialogData } from '@type/Dialog';
import { VideoDialogData } from '@type/Dialog';
import type { List } from '@type/TraktList';
import { Video } from '@type/tmdb/show';

@Injectable({
  providedIn: 'root',
})
export class DialogService {
  private readonly dialog = inject(MatDialog);
  private readonly showService = inject(ShowService);
  private readonly listService = inject(ListService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly listMutations = inject(ListMutationsService);
  private readonly listItemsMutations = inject(ListItemsMutationsService);
  private readonly viewTransition = inject(ViewTransitionService);

  private readonly addListMutation = injectMutation(() =>
    this.listMutations.addListMutationOptions(),
  );

  private readonly manageListsMutation = injectMutation(() =>
    this.listItemsMutations.manageListsMutationOptions(),
  );

  private readonly manageListItemsMutation = injectMutation(() =>
    this.listItemsMutations.manageListItemsMutationOptions(),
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

      const { ListDialogComponent } =
        await import('@shared/components/list-dialog/list-dialog.component');
      const dialogRef = this.dialog.open<InstanceType<typeof ListDialogComponent>, ListsDialogData>(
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
      const { ListItemsDialogComponent } =
        await import('../../pages/lists/ui/list-items-dialog/list-items-dialog.component');
      const dialogRef = this.dialog.open<
        InstanceType<typeof ListItemsDialogComponent>,
        ListItemsDialogData
      >(ListItemsDialogComponent, {
        width: '500px',
        data: { list, listItems, shows: sortedShows },
      });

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
    const { AddListDialogComponent } =
      await import('@shared/components/add-list-dialog/add-list-dialog.component');
    const dialogRef =
      this.dialog.open<InstanceType<typeof AddListDialogComponent>>(AddListDialogComponent);

    try {
      const result: Partial<List> | undefined = await firstValueFrom(dialogRef.afterClosed());
      if (!result) return;

      await this.addListMutation.mutateAsync(result).catch(() => undefined);
    } catch (error) {
      onError(error, this.snackBar);
    }
  }

  async confirm(confirmData: ConfirmDialogData): Promise<boolean> {
    const { ConfirmDialogComponent } =
      await import('@shared/components/confirm-dialog/confirm-dialog.component');
    const dialogRef = this.dialog.open<
      InstanceType<typeof ConfirmDialogComponent>,
      ConfirmDialogData
    >(ConfirmDialogComponent, {
      data: confirmData,
    });

    return firstValueFrom(dialogRef.afterClosed());
  }

  async showTrailer(
    trailer: Video,
    shouldOpen: () => boolean = (): boolean => true,
  ): Promise<MatDialogRef<unknown> | undefined> {
    const [{ VideoDialogComponent }] = await Promise.all([
      import('@shared/components/video-dialog/video-dialog.component'),
      this.viewTransition.whenFinished(),
    ]);
    if (!shouldOpen()) return undefined;
    return this.dialog.open<InstanceType<typeof VideoDialogComponent>, VideoDialogData>(
      VideoDialogComponent,
      {
        width: '65rem',
        maxWidth: '100%',
        panelClass: 'video-dialog',
        backdropClass: 'video-dialog-backdrop',
        closeOnNavigation: false,
        data: { video: trailer },
      },
    );
  }
}
