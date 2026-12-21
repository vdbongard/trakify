import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { injectMutation } from '@tanstack/angular-query';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { ConfigService } from './config.service';
import { DialogService } from './dialog.service';
import { SyncService } from './sync.service';
import { ExecuteApiService } from './execute.api.service';
import { onError } from '@helper/error';
import type { Episode, Season } from '@type/trakt/episode';
import type { Show } from '@type/trakt/show';
import { SyncOptions } from '@type/Sync';
import { EPISODE_BATCH_WINDOW_MS } from '@constants';
import type { PendingEpisodeBatch } from './execute.types';

@Injectable({
  providedIn: 'root',
})
export class ExecuteService {
  tmdbService = inject(TmdbService);
  showService = inject(ShowService);
  configService = inject(ConfigService);
  snackBar = inject(MatSnackBar);
  dialogService = inject(DialogService);
  syncService = inject(SyncService);
  private readonly executeApi = inject(ExecuteApiService);

  private readonly addEpisodeMutation = injectMutation(() =>
    this.executeApi.addEpisodeMutationOptions(),
  );

  private readonly removeEpisodeMutation = injectMutation(() =>
    this.executeApi.removeEpisodeMutationOptions(),
  );

  private readonly addToWatchlistMutation = injectMutation(() =>
    this.executeApi.addToWatchlistMutationOptions(),
  );

  private readonly removeFromWatchlistMutation = injectMutation(() =>
    this.executeApi.removeFromWatchlistMutationOptions(),
  );

  private readonly removeListMutation = injectMutation(() =>
    this.executeApi.removeListMutationOptions(),
  );

  private readonly addShowMutation = injectMutation(() => this.executeApi.addShowMutationOptions());

  private readonly removeShowMutation = injectMutation(() =>
    this.executeApi.removeShowMutationOptions(),
  );

  private readonly addShowHiddenMutation = injectMutation(() =>
    this.executeApi.addShowHiddenMutationOptions(),
  );

  private readonly removeShowHiddenMutation = injectMutation(() =>
    this.executeApi.removeShowHiddenMutationOptions(),
  );

  private readonly addSeasonMutation = injectMutation(() =>
    this.executeApi.addSeasonMutationOptions(),
  );

  private readonly removeSeasonMutation = injectMutation(() =>
    this.executeApi.removeSeasonMutationOptions(),
  );

  private readonly openAddBatches = new Map<number, PendingEpisodeBatch>();
  private readonly openRemoveBatches = new Map<number, PendingEpisodeBatch>();

  async addEpisode(episode: Episode, show: Show): Promise<boolean> {
    return this.addEpisodeMutation
      .mutateAsync({ episode, show })
      .then(() => true)
      .catch(() => false);
  }

  addEpisodeBatched(episode: Episode, show: Show): Promise<boolean> {
    return this.enqueueEpisodeBatch(
      this.openAddBatches,
      episode,
      show,
      () => {
        void this.executeApi.addEpisodeOptimistically(episode, show, { batch: true });
      },
      (batch) => this.addEpisodeMutation.mutateAsync({ episode, show, batch }),
    );
  }

  async removeEpisode(episode: Episode, show: Show): Promise<boolean> {
    return this.removeEpisodeMutation
      .mutateAsync({ episode, show })
      .then(() => true)
      .catch(() => false);
  }

  removeEpisodeBatched(episode: Episode, show: Show): Promise<boolean> {
    return this.enqueueEpisodeBatch(
      this.openRemoveBatches,
      episode,
      show,
      () => this.executeApi.removeEpisodeOptimistically(episode, show),
      (batch) => this.removeEpisodeMutation.mutateAsync({ episode, show, batch }),
    );
  }

  async addToWatchlist(show: Show): Promise<void> {
    await this.addToWatchlistMutation.mutateAsync(show).catch(() => undefined);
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
    const language = this.configService.config.signal().language;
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

  private enqueueEpisodeBatch(
    batches: Map<number, PendingEpisodeBatch>,
    episode: Episode,
    show: Show,
    applyOptimistic: () => void,
    startMutation: (batch: PendingEpisodeBatch) => Promise<void>,
  ): Promise<boolean> {
    const showId = show.ids.trakt;
    const existing = batches.get(showId);
    if (existing) {
      existing.episodes.push(episode);
      if (existing.optimisticReady) {
        applyOptimistic();
      }
      this.resetBatchTimer(batches, showId, existing);
      return existing.promise;
    }

    let resolveFlush!: () => void;
    const readyToSend = new Promise<void>((resolve) => {
      resolveFlush = resolve;
    });
    const batch: PendingEpisodeBatch = {
      episodes: [episode],
      optimisticReady: false,
      resolveFlush,
      readyToSend,
      promise: Promise.resolve(true),
    };
    batches.set(showId, batch);
    this.resetBatchTimer(batches, showId, batch);
    batch.promise = startMutation(batch)
      .then(() => true)
      .catch(() => false);
    return batch.promise;
  }

  private resetBatchTimer(
    batches: Map<number, PendingEpisodeBatch>,
    showId: number,
    batch: PendingEpisodeBatch,
  ): void {
    clearTimeout(batch.timer);
    batch.timer = setTimeout(() => {
      batches.delete(showId);
      batch.resolveFlush();
    }, EPISODE_BATCH_WINDOW_MS);
  }
}
