import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@services/sync.service';
import { onError } from '@helper/error';
import { isLastShowMutation } from '@helper/mutationScope';
import { restoreArrayItem, snapshotArrayItem } from '@helper/queryCache';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Show, ShowHidden } from '@type/trakt/show';
import { ShowApiService } from '../../../pages/shows/data/show.api.service';
import { ShowService } from '../../../pages/shows/data/show.service';
import type { HiddenShowContext } from '@services/execute.types';

@Injectable({
  providedIn: 'root',
})
export class HiddenShowMutationsService {
  private readonly showService = inject(ShowService);
  private readonly showApi = inject(ShowApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);

  addShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return mutationOptions<void, Error, Show, HiddenShowContext>({
      mutationKey: mutationKeys.addShowHidden(),
      onMutate: async (show, context): Promise<HiddenShowContext> => {
        const previousHidden = await this.cancelAndSnapshotHidden(context.client, show);
        const current = this.showService.showsHidden();
        if (!current.some((item) => item.show.ids.trakt === show.ids.trakt)) {
          this.showService.updateShowsHidden([
            ...current,
            {
              hidden_at: new Date().toISOString(),
              show,
              type: 'show',
            },
          ]);
        }
        return { previousHidden };
      },
      mutationFn: async (show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.addShowHidden(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onError: (error, show, onMutateResult, context): void => {
        this.handleHiddenShowError(context.client, show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, _error, _show, _onMutateResult, context): Promise<void> => {
        await this.reconcileHiddenShowsIfStale(context.client);
      },
    });
  }

  removeShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return mutationOptions<void, Error, Show, HiddenShowContext>({
      mutationKey: mutationKeys.removeShowHidden(),
      onMutate: async (show, context): Promise<HiddenShowContext> => {
        const previousHidden = await this.cancelAndSnapshotHidden(context.client, show);
        const showsHidden = this.showService
          .showsHidden()
          .filter((showHidden) => showHidden.show.ids.trakt !== show.ids.trakt);
        this.showService.updateShowsHidden(showsHidden);
        return { previousHidden };
      },
      mutationFn: async (show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.removeShowHidden(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onError: (error, show, onMutateResult, context): void => {
        this.handleHiddenShowError(context.client, show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, _error, _show, _onMutateResult, context): Promise<void> => {
        await this.reconcileHiddenShowsIfStale(context.client);
      },
    });
  }

  private async cancelAndSnapshotHidden(
    client: QueryClient,
    show: Show,
  ): Promise<HiddenShowContext['previousHidden']> {
    await client.cancelQueries({ queryKey: queryKeys.showsHidden() });
    return snapshotArrayItem<ShowHidden>(
      client,
      queryKeys.showsHidden(),
      (item) => item.show.ids.trakt === show.ids.trakt,
    );
  }

  private handleHiddenShowError(
    client: QueryClient,
    showId: number,
    onMutateResult: HiddenShowContext | undefined,
  ): void {
    if (isLastShowMutation(client, mutationKeys.hidden(), showId)) {
      restoreArrayItem<ShowHidden>(
        client,
        queryKeys.showsHidden(),
        onMutateResult?.previousHidden,
        (item) => item.show.ids.trakt === showId,
      );
    } else {
      void client.invalidateQueries({
        queryKey: queryKeys.showsHidden(),
        refetchType: 'none',
      });
    }
  }

  private async reconcileHiddenShowsIfStale(client: QueryClient): Promise<void> {
    if (client.isMutating({ mutationKey: mutationKeys.hidden() }) !== 1) return;
    if (!client.getQueryState(queryKeys.showsHidden())?.isInvalidated) return;
    try {
      await this.syncService.syncNew();
    } catch (error) {
      onError(error, this.snackBar);
    }
  }
}
