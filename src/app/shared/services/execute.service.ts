import { inject, Injectable, WritableSignal } from '@angular/core';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { injectMutation, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ShowService, type ShowsProgressOverviewMap } from '../../pages/shows/data/show.service';
import { ConfigService } from './config.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { TranslationService } from '../../pages/shows/data/translation.service';
import { DialogService } from './dialog.service';
import { SyncService } from './sync.service';
import { SeasonService } from '../../pages/shows/data/season.service';
import { invalidateHistoryQuery } from '../../pages/shows/data/history.service';
import { LoadingState } from '@type/Loading';
import { onError } from '@helper/error';
import {
  OptimisticRollbackTracker,
  type OptimisticRollbackTransaction,
} from '@helper/optimisticRollback';
import type {
  Episode,
  Season,
  Show,
  ShowHidden,
  ShowProgress,
  ShowProgressCompact,
  ShowWatched,
} from '@type/Trakt';
import type { List, WatchlistItem } from '@type/TraktList';
import { SYNTHETIC_EPISODE_TRAKT_ID } from '@helper/episodes';
import { queryKeys } from '@shared/query-keys';
import { SyncOptions } from '@type/Sync';
import { snackBarMinDurationMs } from '@constants';
import { setTimeoutMin } from '@helper/setTimeoutMin';

interface AddEpisodeOptimisticResult {
  withSync: boolean;
  showNewShowSnackBar: boolean;
}

interface EpisodeMutationVariables {
  episode: Episode;
  show: Show;
  state?: WritableSignal<LoadingState>;
  options?: { batch?: boolean };
}

interface SnackBarHandle {
  ref: MatSnackBarRef<TextOnlySnackBar>;
  timeStart: Date;
}

interface AddEpisodeContext {
  tx: OptimisticRollbackTransaction;
  optimisticResult?: AddEpisodeOptimisticResult;
  snackBar?: SnackBarHandle;
}

interface RollbackContext {
  tx: OptimisticRollbackTransaction;
}

interface SnackBarContext {
  snackBar: SnackBarHandle;
}

interface RollbackSnackBarContext extends SnackBarContext {
  tx: OptimisticRollbackTransaction;
}

interface AddSeasonVariables {
  seasonOrNumber: Season | number;
  show: Show;
}

interface RemoveSeasonVariables {
  season: Season;
  show: Show;
}

interface ItemSnapshot<T> {
  hadCache: boolean;
  item: T | undefined;
  index: number;
}

const rollbackScope = {
  overview: (showId: number): string => `overview:${showId}`,
  detail: (showId: number): string => `detail:${showId}`,
  showsWatched: (): string => 'showsWatched',
  watchlist: (showId: number): string => `watchlist:${showId}`,
  hidden: (showId: number): string => `hidden:${showId}`,
  list: (listSlug: string): string => `list:${listSlug}`,
};

@Injectable({
  providedIn: 'root',
})
export class ExecuteService {
  tmdbService = inject(TmdbService);
  showService = inject(ShowService);
  configService = inject(ConfigService);
  snackBar = inject(MatSnackBar);
  listService = inject(ListService);
  episodeService = inject(EpisodeService);
  translationService = inject(TranslationService);
  dialogService = inject(DialogService);
  syncService = inject(SyncService);
  seasonService = inject(SeasonService);
  queryClient = inject(QueryClient);

  private readonly rollbackTracker = new OptimisticRollbackTracker();

  private readonly addEpisodeMutation = injectMutation(() => ({
    mutationKey: ['execute', 'addEpisode'],
    onMutate: async ({
      episode,
      show,
      state,
      options,
    }: EpisodeMutationVariables): Promise<AddEpisodeContext> => {
      state?.set('loading');
      const showId = show.ids.trakt;

      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsWatched() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.watchlist() }),
      ]);

      return this.runWithRollback(async (tx): Promise<AddEpisodeContext> => {
        const showWatchedIndex = this.showService.getShowWatchedIndex(show);
        const showWatched = showWatchedIndex !== -1;

        if (showWatchedIndex > 0) {
          this.snapshotShowsWatched(tx);
        }
        this.snapshotShowProgress(tx, showId);
        if (showWatched) {
          this.snapshotListEntry<WatchlistItem>(
            tx,
            queryKeys.watchlist(),
            rollbackScope.watchlist(showId),
            (item) => item.show.ids.trakt === showId,
          );
        }

        const optimisticResult = await this.addEpisodeOptimistically(episode, show, options);
        const snackBar = optimisticResult?.showNewShowSnackBar
          ? this.openProgressSnackBar('Adding new show...')
          : undefined;

        return { tx, optimisticResult, snackBar };
      });
    },
    mutationFn: async ({ episode, options }: EpisodeMutationVariables): Promise<void> => {
      const res = await firstValueFrom(
        this.episodeService.addEpisode(episode, new Date(), options ?? {}),
      );
      if (res.not_found.episodes.length > 0) {
        throw new Error('Episode(s) not found (addEpisode)');
      }
    },
    onSuccess: async (
      _data: void,
      variables: EpisodeMutationVariables,
      context: AddEpisodeContext | undefined,
    ): Promise<void> => {
      context?.tx.commit();
      this.invalidateHistory();

      try {
        if (context?.optimisticResult?.withSync) {
          await this.syncService.syncNew();
          this.dismissSnackBar(context.snackBar);
        }
        variables.state?.set('success');
      } catch (error) {
        onError(error, this.snackBar, variables.state && [variables.state]);
      }
    },
    onError: (
      error: Error,
      variables: EpisodeMutationVariables,
      context: AddEpisodeContext | undefined,
    ): void => {
      context?.tx.rollback();
      onError(error, this.snackBar, variables.state && [variables.state]);
    },
  }));

  private readonly removeEpisodeMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeEpisode'],
    onMutate: async ({
      episode,
      show,
      state,
    }: EpisodeMutationVariables): Promise<RollbackContext> => {
      state?.set('loading');
      const showId = show.ids.trakt;

      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
      ]);

      return this.runWithRollback((tx): RollbackContext => {
        this.snapshotShowProgress(tx, showId);
        this.removeEpisodeOptimistically(episode, show);
        return { tx };
      });
    },
    mutationFn: async ({ episode, options }: EpisodeMutationVariables): Promise<void> => {
      const res = await firstValueFrom(this.episodeService.removeEpisode(episode, options ?? {}));
      if (res.not_found.episodes.length > 0) {
        throw new Error('Episode(s) not found (removeEpisode)');
      }
    },
    onSuccess: (
      _data: void,
      variables: EpisodeMutationVariables,
      context: RollbackContext | undefined,
    ): void => {
      context?.tx.commit();
      this.invalidateHistory();
      variables.state?.set('success');
    },
    onError: (
      error: Error,
      variables: EpisodeMutationVariables,
      context: RollbackContext | undefined,
    ): void => {
      context?.tx.rollback();
      onError(error, this.snackBar, variables.state && [variables.state]);
    },
  }));

  private readonly addToWatchlistMutation = injectMutation(() => ({
    mutationKey: ['execute', 'addToWatchlist'],
    onMutate: async (show: Show): Promise<RollbackSnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Adding show to the watchlist...');
      await this.queryClient.cancelQueries({ queryKey: queryKeys.watchlist() });

      return this.runWithRollback((tx): RollbackSnackBarContext => {
        this.snapshotListEntry<WatchlistItem>(
          tx,
          queryKeys.watchlist(),
          rollbackScope.watchlist(show.ids.trakt),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        this.listService.addToWatchlistOptimistically(show);
        return { tx, snackBar };
      });
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.listService.addToWatchlist(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: async (
      _data: void,
      show: Show,
      context: RollbackSnackBarContext | undefined,
    ): Promise<void> => {
      context?.tx.commit();
      const language = this.configService.config.s().language;

      try {
        await Promise.all([
          this.listService.syncWatchlist(),
          ...(show.ids.tmdb ? [this.tmdbService.ensureTmdbShow(show)] : []),
          this.syncService.syncShowTranslation(show.ids.trakt, language),
          this.syncService.syncEpisode(show.ids.trakt, 1, 1, language, { tier: 1 }),
        ]);
        this.dismissSnackBar(context?.snackBar);
      } catch (error) {
        onError(error, this.snackBar);
      }
    },
    onError: (error: Error, _show: Show, context: RollbackSnackBarContext | undefined): void => {
      context?.tx.rollback();
      onError(error, this.snackBar);
    },
  }));

  private readonly removeFromWatchlistMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeFromWatchlist'],
    onMutate: async (show: Show): Promise<RollbackSnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Removing show from the watchlist...');
      await this.queryClient.cancelQueries({ queryKey: queryKeys.watchlist() });

      return this.runWithRollback((tx): RollbackSnackBarContext => {
        this.snapshotListEntry<WatchlistItem>(
          tx,
          queryKeys.watchlist(),
          rollbackScope.watchlist(show.ids.trakt),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        this.listService.removeFromWatchlistOptimistically(show);
        return { tx, snackBar };
      });
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.listService.removeFromWatchlist(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: async (
      _data: void,
      show: Show,
      context: RollbackSnackBarContext | undefined,
    ): Promise<void> => {
      context?.tx.commit();
      if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
      this.translationService.removeShowTranslation(show.ids.trakt);
      this.episodeService.removeShowsEpisodes(show);
      this.translationService.removeShowsEpisodesTranslation(show);

      try {
        await this.listService.syncWatchlist();
        this.dismissSnackBar(context?.snackBar);
      } catch (error) {
        onError(error, this.snackBar);
      }
    },
    onError: (error: Error, _show: Show, context: RollbackSnackBarContext | undefined): void => {
      context?.tx.rollback();
      onError(error, this.snackBar);
    },
  }));

  private readonly removeListMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeList'],
    onMutate: async (listSlug: string): Promise<RollbackSnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Removing list...');
      await this.queryClient.cancelQueries({ queryKey: queryKeys.lists() });

      return this.runWithRollback((tx): RollbackSnackBarContext => {
        this.snapshotListEntry<List>(
          tx,
          queryKeys.lists(),
          rollbackScope.list(listSlug),
          (list) => list.ids.slug === listSlug,
        );
        const existingLists = this.queryClient.getQueryData<List[]>(queryKeys.lists());
        if (existingLists) {
          this.queryClient.setQueryData<List[]>(
            queryKeys.lists(),
            existingLists.filter((list) => list.ids.slug !== listSlug),
          );
        }
        return { tx, snackBar };
      });
    },
    mutationFn: async (listSlug: string): Promise<void> => {
      await firstValueFrom(this.listService.removeList({ ids: { slug: listSlug } } as List));
    },
    onSuccess: async (
      _data: void,
      _listSlug: string,
      context: RollbackSnackBarContext | undefined,
    ): Promise<void> => {
      context?.tx.commit();
      try {
        await this.listService.syncLists();
        this.dismissSnackBar(context?.snackBar);
      } catch (error) {
        onError(error, this.snackBar);
      }
    },
    onError: (
      error: Error,
      _listSlug: string,
      context: RollbackSnackBarContext | undefined,
    ): void => {
      context?.tx.rollback();
      onError(error, this.snackBar);
    },
  }));

  private readonly addShowMutation = injectMutation(() => ({
    mutationKey: ['execute', 'addShow'],
    onMutate: async (show: Show): Promise<SnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Marking show as seen...');
      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(show.ids.trakt) }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsWatched() }),
      ]);
      return { snackBar };
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.showService.addShowAsSeen(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: async (
      _data: void,
      _show: Show,
      context: SnackBarContext | undefined,
    ): Promise<void> => {
      this.invalidateHistory();
      try {
        await this.syncService.syncNew();
        this.dismissSnackBar(context?.snackBar);
      } catch (error) {
        onError(error, this.snackBar);
      }
    },
    onError: (error: Error): void => {
      onError(error, this.snackBar);
    },
  }));

  private readonly removeShowMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeShow'],
    onMutate: async (show: Show): Promise<SnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Removing show...');
      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(show.ids.trakt) }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsWatched() }),
      ]);
      return { snackBar };
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.showService.removeShowAsSeen(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: (_data: void, show: Show, context: SnackBarContext | undefined): void => {
      this.invalidateHistory();

      this.showService.removeShowWatched(show);
      if (show.ids.tmdb != null) this.tmdbService.removeShow(show.ids.tmdb);
      this.translationService.removeShowTranslation(show.ids.trakt);
      this.episodeService.removeShowsEpisodes(show);
      this.translationService.removeShowsEpisodesTranslation(show);
      this.showService.removeShowProgress(show.ids.trakt);
      this.showService.removeFavorite(show);

      this.dismissSnackBar(context?.snackBar);
    },
    onError: (error: Error): void => {
      onError(error, this.snackBar);
    },
  }));

  private readonly addShowHiddenMutation = injectMutation(() => ({
    mutationKey: ['execute', 'addShowHidden'],
    onMutate: async (show: Show): Promise<RollbackContext> => {
      await this.queryClient.cancelQueries({ queryKey: queryKeys.showsHidden() });

      return this.runWithRollback((tx): RollbackContext => {
        this.snapshotListEntry<ShowHidden>(
          tx,
          queryKeys.showsHidden(),
          rollbackScope.hidden(show.ids.trakt),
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
        return { tx };
      });
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.showService.addShowHidden(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: (_data: void, _show: Show, context: RollbackContext | undefined): void => {
      context?.tx.commit();
    },
    onError: (error: Error, _show: Show, context: RollbackContext | undefined): void => {
      context?.tx.rollback();
      onError(error, this.snackBar);
    },
  }));

  private readonly removeShowHiddenMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeShowHidden'],
    onMutate: async (show: Show): Promise<RollbackContext> => {
      await this.queryClient.cancelQueries({ queryKey: queryKeys.showsHidden() });

      return this.runWithRollback((tx): RollbackContext => {
        this.snapshotListEntry<ShowHidden>(
          tx,
          queryKeys.showsHidden(),
          rollbackScope.hidden(show.ids.trakt),
          (item) => item.show.ids.trakt === show.ids.trakt,
        );
        const showsHidden = this.showService
          .showsHidden()
          .filter((showHidden) => showHidden.show.ids.trakt !== show.ids.trakt);
        this.showService.updateShowsHidden(showsHidden);
        return { tx };
      });
    },
    mutationFn: async (show: Show): Promise<void> => {
      const res = await firstValueFrom(this.showService.removeShowHidden(show));
      if (res.not_found.shows.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: (_data: void, _show: Show, context: RollbackContext | undefined): void => {
      context?.tx.commit();
    },
    onError: (error: Error, _show: Show, context: RollbackContext | undefined): void => {
      context?.tx.rollback();
      onError(error, this.snackBar);
    },
  }));

  private readonly addSeasonMutation = injectMutation(() => ({
    mutationKey: ['execute', 'addSeason'],
    onMutate: async ({ show }: AddSeasonVariables): Promise<SnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Marking season as seen...');
      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(show.ids.trakt) }),
      ]);
      return { snackBar };
    },
    mutationFn: async ({ seasonOrNumber, show }: AddSeasonVariables): Promise<void> => {
      const season =
        typeof seasonOrNumber === 'number'
          ? await this.seasonService.getSeasonFromNumber(seasonOrNumber, show)
          : seasonOrNumber;

      if (!season) {
        throw new Error('Season does not exist');
      }

      const res = await firstValueFrom(this.seasonService.addSeason(season));
      if (res.not_found.seasons?.length > 0 || res.not_found.shows?.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: (
      _data: void,
      _variables: AddSeasonVariables,
      context: SnackBarContext | undefined,
    ): void => {
      this.invalidateHistory();
      void this.syncService.syncNew();
      this.dismissSnackBar(context?.snackBar);
    },
    onError: (error: Error): void => {
      onError(error, this.snackBar);
    },
  }));

  private readonly removeSeasonMutation = injectMutation(() => ({
    mutationKey: ['execute', 'removeSeason'],
    onMutate: async ({ show }: RemoveSeasonVariables): Promise<SnackBarContext> => {
      const snackBar = this.openProgressSnackBar('Marking season as unseen...');
      await Promise.all([
        this.queryClient.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
        this.queryClient.cancelQueries({ queryKey: queryKeys.showProgress(show.ids.trakt) }),
      ]);
      return { snackBar };
    },
    mutationFn: async ({ season }: RemoveSeasonVariables): Promise<void> => {
      const res = await firstValueFrom(this.seasonService.removeSeason(season));
      if (res.not_found.seasons?.length > 0 || res.not_found.shows?.length > 0) {
        throw new Error('Show(s) not found');
      }
    },
    onSuccess: (
      _data: void,
      _variables: RemoveSeasonVariables,
      context: SnackBarContext | undefined,
    ): void => {
      this.invalidateHistory();
      void this.syncService.syncNew();
      this.dismissSnackBar(context?.snackBar);
    },
    onError: (error: Error): void => {
      onError(error, this.snackBar);
    },
  }));

  private openProgressSnackBar(message: string): SnackBarHandle {
    return {
      ref: this.snackBar.open(message),
      timeStart: new Date(),
    };
  }

  private dismissSnackBar(handle: SnackBarHandle | undefined): void {
    if (!handle) return;
    setTimeoutMin(() => handle.ref.dismiss(), handle.timeStart, snackBarMinDurationMs);
  }

  private async runWithRollback<T>(
    action: (tx: OptimisticRollbackTransaction) => T | Promise<T>,
  ): Promise<T> {
    const tx = this.rollbackTracker.begin();
    try {
      return await action(tx);
    } catch (error) {
      tx.rollback();
      throw error;
    }
  }

  private invalidateHistory(): void {
    invalidateHistoryQuery(this.queryClient);
    void this.queryClient.invalidateQueries({ queryKey: queryKeys.stats() });
  }

  private snapshotShowProgress(tx: OptimisticRollbackTransaction, showId: number): void {
    const overviewMap = this.queryClient.getQueryData<ShowsProgressOverviewMap>(
      queryKeys.showsProgressOverview(),
    );
    const key = String(showId);
    if (overviewMap && key in overviewMap) {
      const previousEntry: ShowProgressCompact | undefined = overviewMap[key];
      tx.add(
        rollbackScope.overview(showId),
        previousEntry,
        (snapshot) => {
          this.queryClient.setQueryData<ShowsProgressOverviewMap>(
            queryKeys.showsProgressOverview(),
            (current) => {
              if (!current) return current;
              const next: ShowsProgressOverviewMap = { ...current };
              if (snapshot === undefined) {
                delete next[key];
              } else {
                next[key] = snapshot;
              }
              return next;
            },
          );
        },
        () => {
          void this.queryClient.invalidateQueries({ queryKey: queryKeys.showsProgressOverview() });
        },
      );
    }

    const previousDetail = this.queryClient.getQueryData<ShowProgress>(
      queryKeys.showProgress(showId),
    );
    if (previousDetail !== undefined) {
      tx.add(
        rollbackScope.detail(showId),
        previousDetail,
        (snapshot) => {
          this.queryClient.setQueryData<ShowProgress>(queryKeys.showProgress(showId), snapshot);
        },
        () => {
          void this.queryClient.invalidateQueries({ queryKey: queryKeys.showProgress(showId) });
        },
      );
    }
  }

  private snapshotShowsWatched(tx: OptimisticRollbackTransaction): void {
    const previousWatched = this.queryClient.getQueryData<ShowWatched[]>(queryKeys.showsWatched());
    if (previousWatched === undefined) return;
    tx.add(
      rollbackScope.showsWatched(),
      previousWatched,
      (snapshot) => {
        this.queryClient.setQueryData<ShowWatched[]>(queryKeys.showsWatched(), snapshot);
      },
      () => {
        void this.queryClient.invalidateQueries({ queryKey: queryKeys.showsWatched() });
      },
    );
  }

  private snapshotListEntry<T>(
    tx: OptimisticRollbackTransaction,
    queryKey: readonly unknown[],
    scopeKey: string,
    matches: (item: T) => boolean,
  ): void {
    const current = this.queryClient.getQueryData<T[]>(queryKey);
    const index = current?.findIndex(matches) ?? -1;
    const snapshot: ItemSnapshot<T> = {
      hadCache: current !== undefined,
      item: index !== -1 ? current![index] : undefined,
      index,
    };

    tx.add(
      scopeKey,
      snapshot,
      (prior) => {
        if (!prior.hadCache) {
          this.queryClient.removeQueries({ queryKey, exact: true });
          return;
        }
        this.queryClient.setQueryData<T[]>(queryKey, (latest) => {
          const base = latest ?? [];
          const withoutItem = base.filter((item) => !matches(item));
          if (!prior.item) {
            return withoutItem;
          }
          const next = [...withoutItem];
          const insertAt = Math.min(Math.max(prior.index, 0), next.length);
          next.splice(insertAt, 0, prior.item);
          return next;
        });
      },
      () => {
        void this.queryClient.invalidateQueries({ queryKey });
      },
    );
  }

  async addEpisode(
    episode: Episode,
    show: Show,
    state?: WritableSignal<LoadingState>,
    options: { batch?: boolean } = {},
  ): Promise<void> {
    await this.addEpisodeMutation
      .mutateAsync({ episode, show, state, options })
      .catch(() => undefined);
  }

  private async addEpisodeOptimistically(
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
          this.configService.config.s().language,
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

  addEpisodeBatched(episode: Episode, show: Show): Promise<void> {
    return this.addEpisode(episode, show, undefined, { batch: true });
  }

  async removeEpisode(
    episode: Episode,
    show: Show,
    state?: WritableSignal<LoadingState>,
    options: { batch?: boolean } = {},
  ): Promise<void> {
    await this.removeEpisodeMutation
      .mutateAsync({ episode, show, state, options })
      .catch(() => undefined);
  }

  private removeEpisodeOptimistically(episode: Episode, show: Show): void {
    this.showService.unmarkEpisodeSeen(show, episode);
  }

  async addToWatchlist(show: Show): Promise<void> {
    await this.addToWatchlistMutation.mutateAsync(show).catch(() => undefined);
  }

  removeEpisodeBatched(episode: Episode, show: Show): Promise<void> {
    return this.removeEpisode(episode, show, undefined, { batch: true });
  }

  async removeFromWatchlist(show: Show): Promise<void> {
    await this.removeFromWatchlistMutation.mutateAsync(show).catch(() => undefined);
  }

  async removeList(listSlug: string): Promise<void> {
    const confirm = await this.dialogService.confirm({
      title: 'Remove list?',
      message: 'Do you want to remove the active list?',
      confirmButton: 'Remove',
    });
    if (!confirm) return;

    await this.removeListMutation.mutateAsync(listSlug).catch(() => undefined);
  }

  async addShow(show: Show, options?: SyncOptions): Promise<void> {
    if (options?.showConfirm) {
      const confirm = await this.dialogService.confirm({
        title: 'Mark as seen?',
        message: 'Do you want to mark the show as seen?',
        confirmButton: 'Mark as seen',
      });
      if (!confirm) return;
    }

    await this.addShowMutation.mutateAsync(show).catch(() => undefined);
  }

  async removeShow(show: Show, options: SyncOptions = { showConfirm: true }): Promise<void> {
    if (options.showConfirm) {
      const confirm = await this.dialogService.confirm({
        title: 'Remove show?',
        message: 'Do you want to remove the show?',
        confirmButton: 'Remove',
      });
      if (!confirm) return;
    }

    await this.removeShowMutation.mutateAsync(show).catch(() => undefined);
  }

  async addShowHidden(show: Show): Promise<void> {
    await this.addShowHiddenMutation.mutateAsync(show).catch(() => undefined);
  }

  async removeShowHidden(show: Show): Promise<void> {
    await this.removeShowHiddenMutation.mutateAsync(show).catch(() => undefined);
  }

  async addSeason(
    seasonOrNumber: Season | number,
    show: Show,
    options?: SyncOptions,
  ): Promise<void> {
    if (options?.showConfirm) {
      const confirm = await this.dialogService.confirm({
        title: 'Mark as seen?',
        message: 'Do you want to mark the season as seen?',
        confirmButton: 'Mark as seen',
      });
      if (!confirm) return;
    }

    await this.addSeasonMutation.mutateAsync({ seasonOrNumber, show }).catch(() => undefined);
  }

  async removeSeason(
    season: Season,
    show: Show,
    options: SyncOptions = { showConfirm: true },
  ): Promise<void> {
    if (options.showConfirm) {
      const confirm = await this.dialogService.confirm({
        title: 'Mark as unseen?',
        message: 'Do you want to mark the season as not seen?',
        confirmButton: 'Mark as unseen',
      });
      if (!confirm) return;
    }

    await this.removeSeasonMutation.mutateAsync({ season, show }).catch(() => undefined);
  }

  async refreshShow(show: Show): Promise<void> {
    const language = this.configService.config.s().language;
    const options: SyncOptions = { force: true };

    try {
      await Promise.all([
        this.showService.syncShowProgress(show.ids.trakt, { force: true }),
        ...(show.ids.tmdb ? [this.tmdbService.refreshTmdbShow(show)] : []),
        this.syncService.syncShowTranslation(show.ids.trakt, language, options),
      ]);
      this.snackBar.open('Show refreshed', undefined, { duration: 2000 });
    } catch (error) {
      onError(error, this.snackBar);
    }
  }
}
