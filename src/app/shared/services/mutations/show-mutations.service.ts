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
import type { Show, ShowWatched } from '@type/trakt/show';
import type { WatchlistItem } from '@type/TraktList';
import { ListService } from '../../../pages/lists/data/list.service';
import { EpisodeService } from '../../../pages/shows/data/episode.service';
import { ShowApiService } from '../../../pages/shows/data/show.api.service';
import { ShowService } from '../../../pages/shows/data/show.service';
import { ShowProgressCacheService } from '../../../pages/shows/data/show-progress-cache.service';
import { TmdbService } from '../../../pages/shows/data/tmdb.service';
import { TranslationService } from '../../../pages/shows/data/translation.service';
import type { AddShowContext, RemoveShowContext } from '../execute.types';
import {
  cancelShowProgressQueries,
  handleShowProgressError,
  invalidateHistoryAndStats,
  markShowProgressStale,
  settleShowProgress,
  snapshotShowProgress,
} from './show-progress-mutation.helpers';

@Injectable({
  providedIn: 'root',
})
export class ShowMutationsService {
  private readonly tmdbService = inject(TmdbService);
  private readonly showService = inject(ShowService);
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly showApi = inject(ShowApiService);
  private readonly listService = inject(ListService);
  private readonly episodeService = inject(EpisodeService);
  private readonly translationService = inject(TranslationService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly queryClient = inject(QueryClient);

  addShowMutationOptions(): KeyedMutationOptions<void, Show, AddShowContext> {
    return mutationOptions<void, Error, Show, AddShowContext>({
      mutationKey: mutationKeys.addShow(),
      onMutate: (show, context): Promise<AddShowContext> =>
        this.onAddShowMutate(show, context.client),
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.addShowAsSeen(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data, show, _onMutateResult, context): void => {
        invalidateHistoryAndStats(this.queryClient);
        if (!isLastShowProgressMutation(context.client, show.ids.trakt)) {
          markShowProgressStale(context.client, show.ids.trakt);
        }
      },
      onError: (error, show, onMutateResult, context): void => {
        const showId = show.ids.trakt;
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
      onSettled: async (_data, error, show, _onMutateResult, context): Promise<void> => {
        await settleShowProgress(
          context.client,
          show.ids.trakt,
          !error,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
      },
    });
  }

  removeShowMutationOptions(): KeyedMutationOptions<void, Show, RemoveShowContext> {
    return mutationOptions<void, Error, Show, RemoveShowContext>({
      mutationKey: mutationKeys.removeShow(),
      onMutate: (show, context): Promise<RemoveShowContext> =>
        this.onRemoveShowMutate(show, context.client),
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.removeShowAsSeen(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data, show): void => {
        invalidateHistoryAndStats(this.queryClient);
        if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
        this.translationService.removeShowTranslation(show.ids.trakt);
        this.episodeService.removeShowsEpisodes(show);
        this.translationService.removeShowsEpisodesTranslation(show);
      },
      onError: (error, show, onMutateResult, context): void => {
        const showId = show.ids.trakt;
        if (onMutateResult?.wasFavorite) {
          this.showService.addFavorite(show);
        }
        handleShowProgressError(context.client, showId, onMutateResult, () => {
          restoreArrayItem<ShowWatched>(
            context.client,
            queryKeys.showsWatched(),
            onMutateResult?.previousWatched,
            (item) => item.show.ids.trakt === showId,
          );
        });
        onError(error, this.snackBar);
      },
      onSettled: async (_data, _error, show, _onMutateResult, context): Promise<void> => {
        await settleShowProgress(
          context.client,
          show.ids.trakt,
          false,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
      },
    });
  }

  private async onAddShowMutate(show: Show, client: QueryClient): Promise<AddShowContext> {
    const showId = show.ids.trakt;
    await cancelShowProgressQueries(client, showId, [
      queryKeys.showsWatched(),
      queryKeys.watchlist(),
    ]);

    const snapshots = snapshotShowProgress(client, showId);
    const previousWatched = snapshotArrayItem<ShowWatched>(
      client,
      queryKeys.showsWatched(),
      (item) => item.show.ids.trakt === showId,
    );
    const previousWatchlist = snapshotArrayItem<WatchlistItem>(
      client,
      queryKeys.watchlist(),
      (item) => item.show.ids.trakt === showId,
    );

    this.showProgressCache.markShowSeen(show);
    this.showService.markShowWatched(show);
    this.listService.removeFromWatchlistOptimistically(show);

    return { ...snapshots, previousWatched, previousWatchlist };
  }

  private async onRemoveShowMutate(show: Show, client: QueryClient): Promise<RemoveShowContext> {
    const showId = show.ids.trakt;
    await cancelShowProgressQueries(client, showId, [queryKeys.showsWatched()]);

    const snapshots = snapshotShowProgress(client, showId);
    const previousWatched = snapshotArrayItem<ShowWatched>(
      client,
      queryKeys.showsWatched(),
      (item) => item.show.ids.trakt === showId,
    );
    const wasFavorite = this.showService.isFavorite(show);

    this.showService.removeShowWatched(show);
    this.showProgressCache.removeShowProgress(showId);
    this.showService.removeFavorite(show);

    return { ...snapshots, previousWatched, wasFavorite };
  }
}
