import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ShowApiService } from '../../pages/shows/data/show.api.service';
import { ConfigService } from './config.service';
import { ListService } from '../../pages/lists/data/list.service';
import { ListApiService } from '../../pages/lists/data/list.api.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { EpisodeApiService } from '../../pages/shows/data/episode.api.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { SyncService } from './sync.service';
import { SeasonService } from '../../pages/shows/data/season.service';
import { SeasonApiService } from '../../pages/shows/data/season.api.service';
import { invalidateHistoryQuery } from '@helper/history';
import { onError } from '@helper/error';
import { isLastShowMutation, isLastShowProgressMutation } from '@helper/mutationScope';
import {
  restoreArrayItem,
  restoreMapEntry,
  snapshotArrayItem,
  snapshotMapEntry,
} from '@helper/queryCache';
import { setTimeoutMin } from '@helper/setTimeoutMin';
import { SNACK_BAR_MIN_DURATION_MS, SYNTHETIC_EPISODE_TRAKT_ID } from '@constants';
import { mutationKeys, queryKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import type { Episode } from '@type/trakt/episode';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { Show, ShowHidden, ShowWatched } from '@type/trakt/show';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import type {
  AddEpisodeContext,
  AddEpisodeOptimisticResult,
  AddSeasonVariables,
  AddShowContext,
  EpisodeMutationVariables,
  HiddenShowContext,
  RemoveListContext,
  RemoveSeasonVariables,
  RemoveShowContext,
  ShowProgressSnapshots,
  SnackBarHandle,
  WatchlistContext,
} from './execute.types';

@Injectable({
  providedIn: 'root',
})
export class ExecuteApiService {
  private readonly tmdbService = inject(TmdbService);
  private readonly showService = inject(ShowService);
  private readonly showApi = inject(ShowApiService);
  private readonly configService = inject(ConfigService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly listService = inject(ListService);
  private readonly listApi = inject(ListApiService);
  private readonly episodeService = inject(EpisodeService);
  private readonly episodeApi = inject(EpisodeApiService);
  private readonly translationService = inject(TranslationService);
  private readonly syncService = inject(SyncService);
  private readonly seasonService = inject(SeasonService);
  private readonly seasonApi = inject(SeasonApiService);
  private readonly queryClient = inject(QueryClient);

  addEpisodeMutationOptions(): KeyedMutationOptions<
    void,
    EpisodeMutationVariables,
    AddEpisodeContext
  > {
    return mutationOptions<void, Error, EpisodeMutationVariables, AddEpisodeContext>({
      mutationKey: mutationKeys.addEpisode(),
      onMutate: async (
        { episode, show, batch }: EpisodeMutationVariables,
        context,
      ): Promise<AddEpisodeContext> => {
        const showId = show.ids.trakt;

        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
          context.client.cancelQueries({ queryKey: queryKeys.showsWatched() }),
          context.client.cancelQueries({ queryKey: queryKeys.watchlist() }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        const showWatchedIndex = this.showService.getShowWatchedIndex(show);
        const showWatched = showWatchedIndex !== -1;
        const previousWatched =
          showWatchedIndex > 0
            ? snapshotArrayItem<ShowWatched>(
                context.client,
                queryKeys.showsWatched(),
                (item) => item.show.ids.trakt === showId,
              )
            : undefined;
        const previousWatchlist = showWatched
          ? snapshotArrayItem<WatchlistItem>(
              context.client,
              queryKeys.watchlist(),
              (item) => item.show.ids.trakt === showId,
            )
          : undefined;

        let optimisticResult: AddEpisodeOptimisticResult | undefined;
        if (batch) {
          for (const batchedEpisode of batch.episodes) {
            optimisticResult = await this.addEpisodeOptimistically(batchedEpisode, show, {
              batch: true,
            });
          }
          batch.optimisticReady = true;
        } else {
          optimisticResult = await this.addEpisodeOptimistically(episode, show);
        }

        const snackBar = optimisticResult?.showNewShowSnackBar
          ? this.openProgressSnackBar('Adding new show...')
          : undefined;

        return {
          ...snapshots,
          previousWatched,
          previousWatchlist,
          optimisticResult,
          snackBar,
        };
      },
      mutationFn: async ({ episode, batch }: EpisodeMutationVariables): Promise<void> => {
        if (batch) {
          await batch.readyToSend;
          const response = await firstValueFrom(this.episodeApi.addEpisodes(batch.episodes));
          if (response.not_found.episodes.length > 0) {
            throw new Error('Episode(s) not found (addEpisode)');
          }
          return;
        }
        const response = await firstValueFrom(
          this.episodeService.addEpisode(episode, new Date(), {}),
        );
        if (response.not_found.episodes.length > 0) {
          throw new Error('Episode(s) not found (addEpisode)');
        }
      },
      onSuccess: (
        _data: void,
        variables: EpisodeMutationVariables,
        onMutateResult: AddEpisodeContext | undefined,
        context,
      ): void => {
        this.invalidateHistory();
        if (
          onMutateResult?.optimisticResult?.withSync &&
          !isLastShowProgressMutation(context.client, variables.show.ids.trakt)
        ) {
          this.markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (
        error: Error,
        variables: EpisodeMutationVariables,
        onMutateResult: AddEpisodeContext | undefined,
        context,
      ): void => {
        const showId = variables.show.ids.trakt;
        this.handleShowProgressError(context.client, showId, onMutateResult, () => {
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
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        variables: EpisodeMutationVariables,
        onMutateResult: AddEpisodeContext | undefined,
        context,
      ): Promise<void> => {
        const showId = variables.show.ids.trakt;
        const shouldSync = !error && Boolean(onMutateResult?.optimisticResult?.withSync);
        await this.settleShowProgress(context.client, showId, shouldSync);
        this.dismissSnackBar(onMutateResult?.snackBar);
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
      onMutate: async (
        { episode, show, batch }: EpisodeMutationVariables,
        context,
      ): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;

        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        if (batch) {
          for (const batchedEpisode of batch.episodes) {
            this.removeEpisodeOptimistically(batchedEpisode, show);
          }
          batch.optimisticReady = true;
        } else {
          this.removeEpisodeOptimistically(episode, show);
        }
        return snapshots;
      },
      mutationFn: async ({ episode, batch }: EpisodeMutationVariables): Promise<void> => {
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
      },
      onSuccess: (): void => {
        this.invalidateHistory();
      },
      onError: (
        error: Error,
        variables: EpisodeMutationVariables,
        onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): void => {
        this.handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        _error: Error | null,
        variables: EpisodeMutationVariables,
        _onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): Promise<void> => {
        await this.settleShowProgress(context.client, variables.show.ids.trakt, false);
      },
    });
  }

  addToWatchlistMutationOptions(): KeyedMutationOptions<void, Show, WatchlistContext> {
    return mutationOptions<void, Error, Show, WatchlistContext>({
      mutationKey: mutationKeys.addToWatchlist(),
      onMutate: async (show: Show, context): Promise<WatchlistContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.watchlist() });

        const previousWatchlist = snapshotArrayItem<WatchlistItem>(
          context.client,
          queryKeys.watchlist(),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        this.listService.addToWatchlistOptimistically(show);
        return { previousWatchlist };
      },
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.listApi.addToWatchlist(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: async (_data: void, show: Show, _onMutateResult, context): Promise<void> => {
        const language = this.configService.config.signal().language;
        if (context.client.isMutating({ mutationKey: mutationKeys.watchlist() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.watchlist(),
            refetchType: 'none',
          });
        }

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
      onError: (
        error: Error,
        show: Show,
        onMutateResult: WatchlistContext | undefined,
        context,
      ): void => {
        if (isLastShowMutation(context.client, mutationKeys.watchlist(), show.ids.trakt)) {
          restoreArrayItem<WatchlistItem>(
            context.client,
            queryKeys.watchlist(),
            onMutateResult?.previousWatchlist,
            (item) => item.show.ids.trakt === show.ids.trakt,
          );
        } else {
          void context.client.invalidateQueries({
            queryKey: queryKeys.watchlist(),
            refetchType: 'none',
          });
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        _show: Show,
        _onMutateResult: WatchlistContext | undefined,
        context,
      ): Promise<void> => {
        if (context.client.isMutating({ mutationKey: mutationKeys.watchlist() }) !== 1) return;
        const isTainted =
          context.client.getQueryState(queryKeys.watchlist())?.isInvalidated ?? false;
        if (!error || isTainted) {
          try {
            await this.listService.syncWatchlist();
          } catch (syncError) {
            onError(syncError, this.snackBar);
          }
        }
      },
    });
  }

  removeFromWatchlistMutationOptions(): KeyedMutationOptions<void, Show, WatchlistContext> {
    return mutationOptions<void, Error, Show, WatchlistContext>({
      mutationKey: mutationKeys.removeFromWatchlist(),
      onMutate: async (show: Show, context): Promise<WatchlistContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.watchlist() });

        const previousWatchlist = snapshotArrayItem<WatchlistItem>(
          context.client,
          queryKeys.watchlist(),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        this.listService.removeFromWatchlistOptimistically(show);
        return { previousWatchlist };
      },
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.listApi.removeFromWatchlist(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data: void, show: Show, _onMutateResult, context): void => {
        if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
        this.translationService.removeShowTranslation(show.ids.trakt);
        this.episodeService.removeShowsEpisodes(show);
        this.translationService.removeShowsEpisodesTranslation(show);

        if (context.client.isMutating({ mutationKey: mutationKeys.watchlist() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.watchlist(),
            refetchType: 'none',
          });
        }
      },
      onError: (
        error: Error,
        show: Show,
        onMutateResult: WatchlistContext | undefined,
        context,
      ): void => {
        if (isLastShowMutation(context.client, mutationKeys.watchlist(), show.ids.trakt)) {
          restoreArrayItem<WatchlistItem>(
            context.client,
            queryKeys.watchlist(),
            onMutateResult?.previousWatchlist,
            (item) => item.show.ids.trakt === show.ids.trakt,
          );
        } else {
          void context.client.invalidateQueries({
            queryKey: queryKeys.watchlist(),
            refetchType: 'none',
          });
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        _show: Show,
        _onMutateResult: WatchlistContext | undefined,
        context,
      ): Promise<void> => {
        if (context.client.isMutating({ mutationKey: mutationKeys.watchlist() }) !== 1) return;
        const isTainted =
          context.client.getQueryState(queryKeys.watchlist())?.isInvalidated ?? false;
        if (!error || isTainted) {
          try {
            await this.listService.syncWatchlist();
          } catch (syncError) {
            onError(syncError, this.snackBar);
          }
        }
      },
    });
  }

  removeListMutationOptions(): KeyedMutationOptions<void, string, RemoveListContext> {
    return mutationOptions<void, Error, string, RemoveListContext>({
      mutationKey: mutationKeys.removeList(),
      onMutate: async (listSlug: string, context): Promise<RemoveListContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.lists() });

        const previousList = snapshotArrayItem<List>(
          context.client,
          queryKeys.lists(),
          (list) => list.ids.slug === listSlug,
        );
        const removedListId = previousList.item?.ids.trakt;
        if (removedListId != null) {
          await context.client.cancelQueries({ queryKey: queryKeys.listItems(removedListId) });
        }
        const previousListItems =
          removedListId != null
            ? context.client.getQueryData<ListItem[]>(queryKeys.listItems(removedListId))
            : undefined;

        const existingLists = context.client.getQueryData<List[]>(queryKeys.lists());
        if (existingLists) {
          context.client.setQueryData<List[]>(
            queryKeys.lists(),
            existingLists.filter((list) => list.ids.slug !== listSlug),
          );
        }
        if (removedListId != null) {
          context.client.removeQueries({
            queryKey: queryKeys.listItems(removedListId),
            exact: true,
          });
        }
        return { previousList, removedListId, previousListItems };
      },
      mutationFn: async (listSlug: string): Promise<void> => {
        await firstValueFrom(this.listApi.removeList({ ids: { slug: listSlug } } as List));
      },
      onSuccess: (_data: void, _listSlug: string, _onMutateResult, context): void => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) > 1) {
          void context.client.invalidateQueries({
            queryKey: queryKeys.lists(),
            refetchType: 'none',
          });
        }
      },
      onError: (
        error: Error,
        listSlug: string,
        onMutateResult: RemoveListContext | undefined,
        context,
      ): void => {
        restoreArrayItem<List>(
          context.client,
          queryKeys.lists(),
          onMutateResult?.previousList,
          (list) => list.ids.slug === listSlug,
        );
        if (
          onMutateResult?.removedListId != null &&
          onMutateResult.previousListItems !== undefined
        ) {
          context.client.setQueryData<ListItem[]>(
            queryKeys.listItems(onMutateResult.removedListId),
            onMutateResult.previousListItems,
          );
        }
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        _listSlug: string,
        _onMutateResult: RemoveListContext | undefined,
        context,
      ): Promise<void> => {
        if (context.client.isMutating({ mutationKey: mutationKeys.lists() }) !== 1) return;
        const isTainted = context.client.getQueryState(queryKeys.lists())?.isInvalidated ?? false;
        if (!error || isTainted) {
          try {
            await this.listService.syncLists();
          } catch (syncError) {
            onError(syncError, this.snackBar);
          }
        }
      },
    });
  }

  addShowMutationOptions(): KeyedMutationOptions<void, Show, AddShowContext> {
    return mutationOptions<void, Error, Show, AddShowContext>({
      mutationKey: mutationKeys.addShow(),
      onMutate: async (show: Show, context): Promise<AddShowContext> => {
        const showId = show.ids.trakt;
        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
          context.client.cancelQueries({ queryKey: queryKeys.showsWatched() }),
          context.client.cancelQueries({ queryKey: queryKeys.watchlist() }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        const previousWatched = snapshotArrayItem<ShowWatched>(
          context.client,
          queryKeys.showsWatched(),
          (item) => item.show.ids.trakt === showId,
        );
        const previousWatchlist = snapshotArrayItem<WatchlistItem>(
          context.client,
          queryKeys.watchlist(),
          (item) => item.show.ids.trakt === showId,
        );

        this.showService.markShowSeen(show);
        this.showService.markShowWatched(show);
        this.listService.removeFromWatchlistOptimistically(show);

        return { ...snapshots, previousWatched, previousWatchlist };
      },
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.addShowAsSeen(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data: void, show: Show, _onMutateResult, context): void => {
        this.invalidateHistory();
        if (!isLastShowProgressMutation(context.client, show.ids.trakt)) {
          this.markShowProgressStale(context.client, show.ids.trakt);
        }
      },
      onError: (
        error: Error,
        show: Show,
        onMutateResult: AddShowContext | undefined,
        context,
      ): void => {
        const showId = show.ids.trakt;
        this.handleShowProgressError(context.client, showId, onMutateResult, () => {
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
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        show: Show,
        _onMutateResult: AddShowContext | undefined,
        context,
      ): Promise<void> => {
        await this.settleShowProgress(context.client, show.ids.trakt, !error);
      },
    });
  }

  removeShowMutationOptions(): KeyedMutationOptions<void, Show, RemoveShowContext> {
    return mutationOptions<void, Error, Show, RemoveShowContext>({
      mutationKey: mutationKeys.removeShow(),
      onMutate: async (show: Show, context): Promise<RemoveShowContext> => {
        const showId = show.ids.trakt;
        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
          context.client.cancelQueries({ queryKey: queryKeys.showsWatched() }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        const previousWatched = snapshotArrayItem<ShowWatched>(
          context.client,
          queryKeys.showsWatched(),
          (item) => item.show.ids.trakt === showId,
        );
        const wasFavorite = this.showService.isFavorite(show);

        this.showService.removeShowWatched(show);
        this.showService.removeShowProgress(showId);
        this.showService.removeFavorite(show);

        return { ...snapshots, previousWatched, wasFavorite };
      },
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.removeShowAsSeen(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data: void, show: Show): void => {
        this.invalidateHistory();

        if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
        this.translationService.removeShowTranslation(show.ids.trakt);
        this.episodeService.removeShowsEpisodes(show);
        this.translationService.removeShowsEpisodesTranslation(show);
      },
      onError: (
        error: Error,
        show: Show,
        onMutateResult: RemoveShowContext | undefined,
        context,
      ): void => {
        const showId = show.ids.trakt;
        if (onMutateResult?.wasFavorite) {
          this.showService.addFavorite(show);
        }
        this.handleShowProgressError(context.client, showId, onMutateResult, () => {
          restoreArrayItem<ShowWatched>(
            context.client,
            queryKeys.showsWatched(),
            onMutateResult?.previousWatched,
            (item) => item.show.ids.trakt === showId,
          );
        });
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        _error: Error | null,
        show: Show,
        _onMutateResult: RemoveShowContext | undefined,
        context,
      ): Promise<void> => {
        await this.settleShowProgress(context.client, show.ids.trakt, false);
      },
    });
  }

  addShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return mutationOptions<void, Error, Show, HiddenShowContext>({
      mutationKey: mutationKeys.addShowHidden(),
      onMutate: async (show: Show, context): Promise<HiddenShowContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.showsHidden() });

        const previousHidden = snapshotArrayItem<ShowHidden>(
          context.client,
          queryKeys.showsHidden(),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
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
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.addShowHidden(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onError: (
        error: Error,
        show: Show,
        onMutateResult: HiddenShowContext | undefined,
        context,
      ): void => {
        this.handleHiddenShowError(context.client, show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        _error: Error | null,
        _show: Show,
        _onMutateResult: HiddenShowContext | undefined,
        context,
      ): Promise<void> => {
        await this.reconcileHiddenShowsIfStale(context.client);
      },
    });
  }

  removeShowHiddenMutationOptions(): KeyedMutationOptions<void, Show, HiddenShowContext> {
    return mutationOptions<void, Error, Show, HiddenShowContext>({
      mutationKey: mutationKeys.removeShowHidden(),
      onMutate: async (show: Show, context): Promise<HiddenShowContext> => {
        await context.client.cancelQueries({ queryKey: queryKeys.showsHidden() });

        const previousHidden = snapshotArrayItem<ShowHidden>(
          context.client,
          queryKeys.showsHidden(),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        const showsHidden = this.showService
          .showsHidden()
          .filter((showHidden) => showHidden.show.ids.trakt !== show.ids.trakt);
        this.showService.updateShowsHidden(showsHidden);
        return { previousHidden };
      },
      mutationFn: async (show: Show): Promise<void> => {
        const response = await firstValueFrom(this.showApi.removeShowHidden(show));
        if (response.not_found.shows.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onError: (
        error: Error,
        show: Show,
        onMutateResult: HiddenShowContext | undefined,
        context,
      ): void => {
        this.handleHiddenShowError(context.client, show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        _error: Error | null,
        _show: Show,
        _onMutateResult: HiddenShowContext | undefined,
        context,
      ): Promise<void> => {
        await this.reconcileHiddenShowsIfStale(context.client);
      },
    });
  }

  addSeasonMutationOptions(): KeyedMutationOptions<
    void,
    AddSeasonVariables,
    ShowProgressSnapshots
  > {
    return mutationOptions<void, Error, AddSeasonVariables, ShowProgressSnapshots>({
      mutationKey: mutationKeys.addSeason(),
      onMutate: async (
        { seasonOrNumber, show }: AddSeasonVariables,
        context,
      ): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;
        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        const seasonNumber =
          typeof seasonOrNumber === 'number' ? seasonOrNumber : seasonOrNumber.number;
        this.showService.markSeasonSeen(show, seasonNumber);
        return snapshots;
      },
      mutationFn: async ({ seasonOrNumber, show }: AddSeasonVariables): Promise<void> => {
        const season =
          typeof seasonOrNumber === 'number'
            ? await this.seasonService.getSeasonFromNumber(seasonOrNumber, show)
            : seasonOrNumber;

        if (!season) {
          throw new Error('Season does not exist');
        }

        const response = await firstValueFrom(this.seasonApi.addSeason(season));
        if (response.not_found.seasons?.length > 0 || response.not_found.shows?.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data: void, variables: AddSeasonVariables, _onMutateResult, context): void => {
        this.invalidateHistory();
        if (!isLastShowProgressMutation(context.client, variables.show.ids.trakt)) {
          this.markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (
        error: Error,
        variables: AddSeasonVariables,
        onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): void => {
        this.handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        variables: AddSeasonVariables,
        _onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): Promise<void> => {
        await this.settleShowProgress(context.client, variables.show.ids.trakt, !error);
      },
    });
  }

  removeSeasonMutationOptions(): KeyedMutationOptions<
    void,
    RemoveSeasonVariables,
    ShowProgressSnapshots
  > {
    return mutationOptions<void, Error, RemoveSeasonVariables, ShowProgressSnapshots>({
      mutationKey: mutationKeys.removeSeason(),
      onMutate: async (
        { season, show }: RemoveSeasonVariables,
        context,
      ): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;
        await Promise.all([
          context.client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
          context.client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
        ]);

        const snapshots = this.snapshotShowProgress(context.client, showId);
        this.showService.unmarkSeasonSeen(show, season.number);
        return snapshots;
      },
      mutationFn: async ({ season }: RemoveSeasonVariables): Promise<void> => {
        const response = await firstValueFrom(this.seasonApi.removeSeason(season));
        if (response.not_found.seasons?.length > 0 || response.not_found.shows?.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (
        _data: void,
        variables: RemoveSeasonVariables,
        _onMutateResult,
        context,
      ): void => {
        this.invalidateHistory();
        if (!isLastShowProgressMutation(context.client, variables.show.ids.trakt)) {
          this.markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (
        error: Error,
        variables: RemoveSeasonVariables,
        onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): void => {
        this.handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (
        _data: void | undefined,
        error: Error | null,
        variables: RemoveSeasonVariables,
        _onMutateResult: ShowProgressSnapshots | undefined,
        context,
      ): Promise<void> => {
        await this.settleShowProgress(context.client, variables.show.ids.trakt, !error);
      },
    });
  }

  async addEpisodeOptimistically(
    episode: Episode,
    show: Show,
    options: { batch?: boolean } = {},
  ): Promise<AddEpisodeOptimisticResult | undefined> {
    let nextEpisodeNumbers: { season: number; number: number } | undefined = undefined;

    const showWatchedIndex = this.showService.getShowWatchedIndex(show);
    const showWatched = showWatchedIndex !== -1;
    if (showWatchedIndex > 0) {
      this.showService.moveShowWatchedToFront(showWatchedIndex);
    }

    const preMarkProgress = this.showService.getShowProgress(show);
    const showIsNew = !showWatched && !!preMarkProgress && preMarkProgress.completed === 0;
    const advanceNeeded = this.showService.markEpisodeSeen(show, episode);
    const showProgress = this.showService.getShowProgress(show);

    if (showProgress && advanceNeeded && show.ids.tmdb != null) {
      const nextEpisodeTmdb = this.tmdbService.getTmdbEpisode(
        show,
        episode.season,
        episode.number + 1,
      );

      if (!nextEpisodeTmdb) {
        const tmdbShow = await this.tmdbService.ensureTmdbShow(show).catch(() => null);
        if (tmdbShow) {
          const nextSeasonTmdb = tmdbShow.seasons.find(
            (season) => season.season_number === episode.season + 1,
          );

          if (!nextSeasonTmdb?.episode_count) {
            this.showService.clearNextEpisode(show);
          } else {
            nextEpisodeNumbers = { season: nextSeasonTmdb.season_number, number: 1 };
            this.showService.setNextEpisode(show, {
              ids: { trakt: SYNTHETIC_EPISODE_TRAKT_ID },
              number: 1,
              season: nextSeasonTmdb.season_number,
              title: null,
            });
          }
        }
      } else {
        nextEpisodeNumbers = {
          season: nextEpisodeTmdb.season_number,
          number: nextEpisodeTmdb.episode_number,
        };
      }
    }

    if (!showProgress) {
      return { withSync: true, showNewShowSnackBar: !showWatched };
    }

    if (showWatched) {
      this.listService.removeFromWatchlistOptimistically(show);
    }

    if (nextEpisodeNumbers && showProgress) {
      const targetNext = nextEpisodeNumbers;
      const tasks: Promise<void>[] = [
        this.episodeService
          .fetchEpisode(show, targetNext.season, targetNext.number)
          .then((fetchedEpisode) => {
            const nextEpisodeCompact =
              this.episodeService.getEpisodeFromEpisodeFull(fetchedEpisode);
            const currentNext = this.showService.getShowProgress(show)?.next_episode;
            const isAhead =
              currentNext != null &&
              (currentNext.season > targetNext.season ||
                (currentNext.season === targetNext.season &&
                  currentNext.number > targetNext.number));
            if (!isAhead) {
              this.showService.setNextEpisode(show, nextEpisodeCompact);
            }
          }),
        this.syncService.syncEpisode(
          show.ids.trakt,
          targetNext.season,
          targetNext.number,
          this.configService.config.signal().language,
        ),
        ...(show.ids.tmdb
          ? [
              this.tmdbService
                .ensureTmdbSeason(show.ids.tmdb, targetNext.season)
                .then(() => undefined),
            ]
          : []),
      ];

      const lookahead = Promise.allSettled(tasks);
      if (!options.batch) {
        await lookahead;
      }
      return showWatched ? undefined : { withSync: true, showNewShowSnackBar: showIsNew };
    }

    return showWatched ? undefined : { withSync: true, showNewShowSnackBar: showIsNew };
  }

  removeEpisodeOptimistically(episode: Episode, show: Show): void {
    this.showService.unmarkEpisodeSeen(show, episode);
  }

  private openProgressSnackBar(message: string): SnackBarHandle {
    return {
      ref: this.snackBar.open(message),
      timeStart: new Date(),
    };
  }

  private dismissSnackBar(handle: SnackBarHandle | undefined): void {
    if (!handle) return;
    setTimeoutMin(() => handle.ref.dismiss(), handle.timeStart, SNACK_BAR_MIN_DURATION_MS);
  }

  private invalidateHistory(): void {
    invalidateHistoryQuery(this.queryClient);
    void this.queryClient.invalidateQueries({ queryKey: queryKeys.stats() });
  }

  private snapshotShowProgress(client: QueryClient, showId: number): ShowProgressSnapshots {
    const previousOverview = snapshotMapEntry<ShowProgressCompact>(
      client,
      queryKeys.showsProgressOverview(),
      String(showId),
    );
    const previousDetail = client.getQueryData<ShowProgress>(queryKeys.showProgress(showId));
    return {
      previousOverview,
      previousDetail,
      hadDetail: previousDetail !== undefined,
    };
  }

  private restoreShowProgress(
    client: QueryClient,
    showId: number,
    snapshots: ShowProgressSnapshots | undefined,
  ): void {
    if (!snapshots) return;
    restoreMapEntry<ShowProgressCompact>(
      client,
      queryKeys.showsProgressOverview(),
      String(showId),
      snapshots.previousOverview,
    );
    if (snapshots.hadDetail && snapshots.previousDetail !== undefined) {
      client.setQueryData<ShowProgress>(queryKeys.showProgress(showId), snapshots.previousDetail);
    } else if (!snapshots.hadDetail) {
      client.removeQueries({ queryKey: queryKeys.showProgress(showId), exact: true });
    }
  }

  private markShowProgressStale(client: QueryClient, showId: number): void {
    void client.invalidateQueries({
      queryKey: queryKeys.showsProgressOverview(),
      refetchType: 'none',
    });
    void client.invalidateQueries({
      queryKey: queryKeys.showProgress(showId),
      refetchType: 'none',
    });
  }

  private handleShowProgressError(
    client: QueryClient,
    showId: number,
    snapshots: ShowProgressSnapshots | undefined,
    restoreExtras?: () => void,
  ): void {
    if (isLastShowProgressMutation(client, showId)) {
      this.restoreShowProgress(client, showId, snapshots);
      restoreExtras?.();
    } else {
      this.markShowProgressStale(client, showId);
    }
  }

  private async settleShowProgress(
    client: QueryClient,
    showId: number,
    syncRequested: boolean,
  ): Promise<void> {
    if (!isLastShowProgressMutation(client, showId)) return;
    const overviewInvalidated =
      client.getQueryState(queryKeys.showsProgressOverview())?.isInvalidated ?? false;
    const detailInvalidated =
      client.getQueryState(queryKeys.showProgress(showId))?.isInvalidated ?? false;

    if (overviewInvalidated) {
      void client.invalidateQueries({ queryKey: queryKeys.showsProgressOverview() });
    }
    if (detailInvalidated) {
      void client.invalidateQueries({ queryKey: queryKeys.showProgress(showId) });
    }
    if (syncRequested || overviewInvalidated || detailInvalidated) {
      try {
        await this.syncService.syncNew();
      } catch (error) {
        onError(error, this.snackBar);
      }
    }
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
