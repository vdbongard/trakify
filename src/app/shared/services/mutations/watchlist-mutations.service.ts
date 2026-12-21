import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { ConfigService } from '@services/config.service';
import { SyncService } from '@services/sync.service';
import { onError } from '@helper/error';
import { isLastShowMutation } from '@helper/mutationScope';
import { restoreArrayItem, snapshotArrayItem } from '@helper/queryCache';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Show } from '@type/trakt/show';
import type { WatchlistItem } from '@type/TraktList';
import { ListApiService } from '../../../pages/lists/data/list.api.service';
import { ListService } from '../../../pages/lists/data/list.service';
import { EpisodeService } from '../../../pages/shows/data/episode.service';
import { TmdbService } from '../../../pages/shows/data/tmdb.service';
import { TranslationService } from '../../../pages/shows/data/translation.service';
import type { WatchlistContext } from '../execute.types';

@Injectable({
  providedIn: 'root',
})
export class WatchlistMutationsService {
  private readonly tmdbService = inject(TmdbService);
  private readonly configService = inject(ConfigService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly listService = inject(ListService);
  private readonly listApi = inject(ListApiService);
  private readonly episodeService = inject(EpisodeService);
  private readonly translationService = inject(TranslationService);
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
        if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
        this.translationService.removeShowTranslation(show.ids.trakt);
        this.episodeService.removeShowsEpisodes(show);
        this.translationService.removeShowsEpisodesTranslation(show);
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
