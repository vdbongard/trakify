import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '@core/config/config.service';
import { SyncService } from '@core/sync/sync.service';
import { onError } from '@core/http/error';
import { isLastShowMutation } from '@shared/mutations/mutation-scope';
import { restoreArrayItem, snapshotArrayItem } from '@core/query/query-cache';
import { mutationKeys, queryKeys } from '@core/query/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Show } from '@type/trakt/show';
import type { WatchlistItem } from '@type/TraktList';
import { ListApiService } from '@core/data/lists/list.api.service';
import { ListService } from '@core/data/lists/list.service';
import { TmdbService } from '@core/data/tmdb/tmdb.service';
import type { WatchlistContext } from '@shared/mutations/execute.types';
import { ShowCacheCleanupService } from './show-cache-cleanup.service';

@Injectable({
  providedIn: 'root',
})
export class WatchlistMutationsService {
  private readonly tmdbService = inject(TmdbService);
  private readonly configService = inject(ConfigService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly listService = inject(ListService);
  private readonly listApi = inject(ListApiService);
  private readonly showCacheCleanup = inject(ShowCacheCleanupService);
  private readonly syncService = inject(SyncService);

  addToWatchlistMutationOptions(): KeyedMutationOptions<void, Show, WatchlistContext> {
    return mutationOptions<void, Error, Show, WatchlistContext>({
      mutationKey: mutationKeys.addToWatchlist(),
      onMutate: async (show, context): Promise<WatchlistContext> => {
        const previousWatchlist = await this.cancelAndSnapshotWatchlist(context.client, show);
        this.listService.addToWatchlistOptimistically(show);
        return { previousWatchlist };
      },
      mutationFn: async (show): Promise<void> => {
        const response = await firstValueFrom(this.listApi.addToWatchlist(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: async (_data, show, _onMutateResult, context): Promise<void> => {
        this.markWatchlistStaleIfConcurrent(context.client);
        const language = this.configService.config.signal().language;
        try {
          await Promise.all([
            ...(show.ids.tmdb ? [this.tmdbService.ensureTmdbShow(show)] : []),
            this.syncService.syncShowTranslation(show.ids.trakt, language),
            this.syncService.syncEpisode(show.ids.trakt, 1, 1, language, { tier: 1 }),
          ]);
        } catch (error) {
          onError(error, this.snackBar);
        }
      },
      onError: (error, show, onMutateResult, context): void =>
        this.handleWatchlistError(error, show, onMutateResult, context.client),
      onSettled: async (_data, error, _show, _onMutateResult, context): Promise<void> =>
        this.settleWatchlist(context.client, error),
    });
  }

  removeFromWatchlistMutationOptions(): KeyedMutationOptions<void, Show, WatchlistContext> {
    return mutationOptions<void, Error, Show, WatchlistContext>({
      mutationKey: mutationKeys.removeFromWatchlist(),
      onMutate: async (show, context): Promise<WatchlistContext> => {
        const previousWatchlist = await this.cancelAndSnapshotWatchlist(context.client, show);
        this.listService.removeFromWatchlistOptimistically(show);
        return { previousWatchlist };
      },
      mutationFn: async (show): Promise<void> => {
        const response = await firstValueFrom(this.listApi.removeFromWatchlist(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data, show, _onMutateResult, context): void => {
        this.showCacheCleanup.evictRemovedShow(show);
        this.markWatchlistStaleIfConcurrent(context.client);
      },
      onError: (error, show, onMutateResult, context): void =>
        this.handleWatchlistError(error, show, onMutateResult, context.client),
      onSettled: async (_data, error, _show, _onMutateResult, context): Promise<void> =>
        this.settleWatchlist(context.client, error),
    });
  }

  private async cancelAndSnapshotWatchlist(
    client: QueryClient,
    show: Show,
  ): Promise<WatchlistContext['previousWatchlist']> {
    await client.cancelQueries({ queryKey: queryKeys.watchlist() });
    return snapshotArrayItem<WatchlistItem>(
      client,
      queryKeys.watchlist(),
      (item) => item.show.ids.trakt === show.ids.trakt,
    );
  }

  private markWatchlistStaleIfConcurrent(client: QueryClient): void {
    if (client.isMutating({ mutationKey: mutationKeys.watchlist() }) > 1) {
      void client.invalidateQueries({
        queryKey: queryKeys.watchlist(),
        refetchType: 'none',
      });
    }
  }

  private handleWatchlistError(
    error: Error,
    show: Show,
    onMutateResult: WatchlistContext | undefined,
    client: QueryClient,
  ): void {
    if (isLastShowMutation(client, mutationKeys.watchlist(), show.ids.trakt)) {
      restoreArrayItem<WatchlistItem>(
        client,
        queryKeys.watchlist(),
        onMutateResult?.previousWatchlist,
        (item) => item.show.ids.trakt === show.ids.trakt,
      );
    } else {
      void client.invalidateQueries({
        queryKey: queryKeys.watchlist(),
        refetchType: 'none',
      });
    }
    onError(error, this.snackBar);
  }

  private async settleWatchlist(client: QueryClient, error: Error | null): Promise<void> {
    if (client.isMutating({ mutationKey: mutationKeys.watchlist() }) !== 1) return;
    const isTainted = client.getQueryState(queryKeys.watchlist())?.isInvalidated ?? false;
    if (!error || isTainted) {
      try {
        await this.listService.syncWatchlist();
      } catch (syncError) {
        onError(syncError, this.snackBar);
      }
    }
  }
}
