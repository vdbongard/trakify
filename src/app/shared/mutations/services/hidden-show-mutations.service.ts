import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@core/sync/sync.service';
import { onError } from '@core/http/error';
import { isLastShowMutation } from '@shared/mutations/mutation-scope';
import { restoreArrayItem, snapshotArrayItem } from '@core/query/query-cache';
import { mutationKeys, queryKeys } from '@core/query/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Show, ShowHidden } from '@type/trakt/show';
import { ShowApiService } from '@core/data/shows/show.api.service';
import { ShowService } from '@core/data/shows/show.service';
import type { HiddenShowContext } from '@shared/mutations/execute.types';

@Injectable({
  providedIn: 'root',
})
export class HiddenShowMutationsService {
  private readonly showService = inject(ShowService);
  private readonly showApi = inject(ShowApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);

  addShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return this.createHiddenShowMutationOptions(
      mutationKeys.addShowHidden(),
      (show) => {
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
      },
      (show) => firstValueFrom(this.showApi.addShowHidden(show)),
    );
  }

  removeShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return this.createHiddenShowMutationOptions(
      mutationKeys.removeShowHidden(),
      (show) => {
        const showsHidden = this.showService
          .showsHidden()
          .filter((showHidden) => showHidden.show.ids.trakt !== show.ids.trakt);
        this.showService.updateShowsHidden(showsHidden);
      },
      (show) => firstValueFrom(this.showApi.removeShowHidden(show)),
    );
  }

  private createHiddenShowMutationOptions(
    mutationKey: readonly unknown[],
    applyOptimisticUpdate: (show: Show) => void,
    sendRequest: (show: Show) => Promise<{ not_found: { shows: unknown[] } }>,
  ): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return mutationOptions<void, Error, Show, HiddenShowContext>({
      mutationKey,
      onMutate: async (show, context): Promise<HiddenShowContext> => {
        const previousHidden = await this.cancelAndSnapshotHidden(context.client, show);
        applyOptimisticUpdate(show);
        return { previousHidden };
      },
      mutationFn: async (show): Promise<void> => {
        const response = await sendRequest(show);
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
