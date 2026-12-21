import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@services/sync.service';
import { onError } from '@helper/error';
import { isLastShowProgressMutation } from '@helper/mutationScope';
import { restoreArrayItem, snapshotArrayItem } from '@helper/queryCache';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { ShowWatched } from '@type/trakt/show';
import type { WatchlistItem } from '@type/TraktList';
import { EpisodeApiService } from '../../../pages/shows/data/episode.api.service';
import { EpisodeService } from '../../../pages/shows/data/episode.service';
import { ShowService } from '../../../pages/shows/data/show.service';
import type {
  AddEpisodeContext,
  AddEpisodeOptimisticResult,
  EpisodeMutationVariables,
  ShowProgressSnapshots,
} from '@services/execute.types';
import { EpisodeOptimisticService } from './episode-optimistic.service';
import {
  cancelShowProgressQueries,
  dismissSnackBar,
  handleShowProgressError,
  invalidateHistoryAndStats,
  markShowProgressStale,
  openProgressSnackBar,
  settleShowProgress,
  snapshotShowProgress,
} from './show-progress-mutation.helpers';

@Injectable({
  providedIn: 'root',
})
export class EpisodeMutationsService {
  private readonly showService = inject(ShowService);
  private readonly episodeService = inject(EpisodeService);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly episodeOptimistic = inject(EpisodeOptimisticService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly queryClient = inject(QueryClient);

  addEpisodeMutationOptions(): KeyedMutationOptions<
    void,
    EpisodeMutationVariables,
    AddEpisodeContext
  > {
    return mutationOptions<void, Error, EpisodeMutationVariables, AddEpisodeContext>({
      mutationKey: mutationKeys.addEpisode(),
      onMutate: (variables, context): Promise<AddEpisodeContext> =>
        this.onAddEpisodeMutate(variables, context.client),
      mutationFn: (variables): Promise<void> => this.sendAddEpisode(variables),
      onSuccess: (_data, variables, onMutateResult, context): void => {
        invalidateHistoryAndStats(this.queryClient);
        if (
          onMutateResult?.optimisticResult?.withSync &&
          !isLastShowProgressMutation(context.client, variables.show.ids.trakt)
        ) {
          markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (error, variables, onMutateResult, context): void => {
        const showId = variables.show.ids.trakt;
        handleShowProgressError(context.client, showId, onMutateResult, () => {
          restoreArrayItem<ShowWatched>(
            context.client,
            queryKeys.showsWatched(),
            onMutateResult?.previousWatched,
            (item) => item.show.ids.trakt === showId,
          );
          restoreArrayItem<WatchlistItem>(
            context.client,
            queryKeys.watchlist(),
            onMutateResult?.previousWatchlist,
            (item) => item.show.ids.trakt === showId,
          );
        });
        onError(error, this.snackBar);
      },
      onSettled: async (_data, error, variables, onMutateResult, context): Promise<void> => {
        const shouldSync = !error && Boolean(onMutateResult?.optimisticResult?.withSync);
        await settleShowProgress(
          context.client,
          variables.show.ids.trakt,
          shouldSync,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
        dismissSnackBar(onMutateResult?.snackBar);
      },
    });
  }

  removeEpisodeMutationOptions(): KeyedMutationOptions<
    void,
    EpisodeMutationVariables,
    ShowProgressSnapshots
  > {
    return mutationOptions<void, Error, EpisodeMutationVariables, ShowProgressSnapshots>({
      mutationKey: mutationKeys.removeEpisode(),
      onMutate: async ({ episode, show, batch }, context): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;
        await cancelShowProgressQueries(context.client, showId);
        const snapshots = snapshotShowProgress(context.client, showId);
        if (batch) {
          for (const batchedEpisode of batch.episodes) {
            this.episodeOptimistic.removeEpisodeOptimistically(batchedEpisode, show);
          }
          batch.optimisticReady = true;
        } else {
          this.episodeOptimistic.removeEpisodeOptimistically(episode, show);
        }
        return snapshots;
      },
      mutationFn: (variables): Promise<void> => this.sendRemoveEpisode(variables),
      onSuccess: (): void => {
        invalidateHistoryAndStats(this.queryClient);
      },
      onError: (error, variables, onMutateResult, context): void => {
        handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, _error, variables, _onMutateResult, context): Promise<void> => {
        await settleShowProgress(
          context.client,
          variables.show.ids.trakt,
          false,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
      },
    });
  }

  private async onAddEpisodeMutate(
    { episode, show, batch }: EpisodeMutationVariables,
    client: QueryClient,
  ): Promise<AddEpisodeContext> {
    const showId = show.ids.trakt;
    await cancelShowProgressQueries(client, showId, [
      queryKeys.showsWatched(),
      queryKeys.watchlist(),
    ]);

    const snapshots = snapshotShowProgress(client, showId);
    const showWatchedIndex = this.showService.getShowWatchedIndex(show);
    const showWatched = showWatchedIndex !== -1;
    const previousWatched =
      showWatchedIndex > 0
        ? snapshotArrayItem<ShowWatched>(
            client,
            queryKeys.showsWatched(),
            (item) => item.show.ids.trakt === showId,
          )
        : undefined;
    const previousWatchlist = showWatched
      ? snapshotArrayItem<WatchlistItem>(
          client,
          queryKeys.watchlist(),
          (item) => item.show.ids.trakt === showId,
        )
      : undefined;

    let optimisticResult: AddEpisodeOptimisticResult | undefined;
    if (batch) {
      for (const batchedEpisode of batch.episodes) {
        optimisticResult = await this.episodeOptimistic.addEpisodeOptimistically(
          batchedEpisode,
          show,
          { batch: true },
        );
      }
      batch.optimisticReady = true;
    } else {
      optimisticResult = await this.episodeOptimistic.addEpisodeOptimistically(episode, show);
    }

    const snackBar = optimisticResult?.showNewShowSnackBar
      ? openProgressSnackBar(this.snackBar, 'Adding new show...')
      : undefined;

    return { ...snapshots, previousWatched, previousWatchlist, optimisticResult, snackBar };
  }

  private async sendAddEpisode({ episode, batch }: EpisodeMutationVariables): Promise<void> {
    if (batch) {
      await batch.readyToSend;
      const response = await firstValueFrom(this.episodeApi.addEpisodes(batch.episodes));
      if (response.not_found.episodes.length > 0) {
        throw new Error('Episode(s) not found (addEpisode)');
      }
      return;
    }
    const response = await firstValueFrom(this.episodeService.addEpisode(episode, new Date(), {}));
    if (response.not_found.episodes.length > 0) {
      throw new Error('Episode(s) not found (addEpisode)');
    }
  }

  private async sendRemoveEpisode({ episode, batch }: EpisodeMutationVariables): Promise<void> {
    if (batch) {
      await batch.readyToSend;
      const response = await firstValueFrom(this.episodeApi.removeEpisodes(batch.episodes));
      if (response.not_found.episodes.length > 0) {
        throw new Error('Episode(s) not found (removeEpisode)');
      }
      return;
    }
    const response = await firstValueFrom(this.episodeService.removeEpisode(episode, {}));
    if (response.not_found.episodes.length > 0) {
      throw new Error('Episode(s) not found (removeEpisode)');
    }
  }
}
