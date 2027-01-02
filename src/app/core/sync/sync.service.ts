import { computed, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { QueryClient } from '@tanstack/angular-query';
import { catchError, delay, finalize, from, Observable, of, switchMap, tap } from 'rxjs';
import { ALL_SYNC_TARGETS, EMPTY_SYNC_TARGETS, TIER_1_QUERY_DEFAULTS } from '@constants';
import { onError } from '@core/http/error';
import { fetchParsed } from '@core/http/fetch-parsed';
import { getQueryParameter } from './get-query-parameter';
import { shouldSyncOnLogin } from './sync-policy';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { API } from '@core/http/api';
import { queryKeys } from '@core/query/query-keys';
import { cleanupLegacyServerCacheStorage } from '@core/query/query-persistence';
import type { SyncEpisodeOptions, SyncFailures, SyncOptions, SyncTarget } from '@type/Sync';
import type { LastActivity } from '@type/trakt/user';
import { lastActivitySchema } from '@type/trakt/user';
import { ShowService } from '@core/data/shows/show.service';
import { AuthService } from '@core/auth/auth.service';
import { ConfigService } from '@core/config/config.service';
import { SyncStepsService } from './sync-steps.service';
import {
  collectSyncFailures,
  completeSyncBookkeeping,
  createStageCollector,
  removeSyncTargets,
  reportSyncFinished,
  runSyncStep,
} from './sync.helpers';

@Injectable({
  providedIn: 'root',
})
export class SyncService {
  private readonly http = inject(HttpClient);
  private readonly showService = inject(ShowService);
  private readonly configService = inject(ConfigService);
  private readonly authService = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly queryClient = inject(QueryClient);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly steps = inject(SyncStepsService);

  isSyncing = signal(false);
  private readonly activeTargets = signal<ReadonlySet<SyncTarget>>(EMPTY_SYNC_TARGETS);
  private readonly loginSyncSettled = signal(false);

  private readonly isLoginSyncScheduled = computed<boolean>(() => {
    const isAuthenticated =
      this.authService.isLoggedIn() || (this.authService.isRefreshing?.() ?? false);
    if (!isAuthenticated || this.loginSyncSettled() || getQueryParameter('sync') === '0') {
      return false;
    }
    if (this.queryPersistence?.isRestoring?.()) return true;
    return shouldSyncOnLogin(
      this.configService.config.signal().lastFetchedAt.sync,
      this.showService.hasShowsWatchedCache(),
    );
  });

  readonly pendingTargets = computed<ReadonlySet<SyncTarget>>(() => {
    const active = this.activeTargets();
    if (active.size > 0) return active;
    return this.isLoginSyncScheduled() ? ALL_SYNC_TARGETS : EMPTY_SYNC_TARGETS;
  });

  private previousLoggedIn: boolean | undefined;

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.lastActivity(), TIER_1_QUERY_DEFAULTS);
    cleanupLegacyServerCacheStorage();
    this.subscribeToLoginSync();
  }

  isSyncingTarget(target: SyncTarget): boolean {
    return this.pendingTargets().has(target);
  }

  fetchLastActivity(): Promise<LastActivity> {
    return fetchParsed(this.http.get<LastActivity>(API.syncLastActivities), lastActivitySchema);
  }

  async sync(lastActivity?: LastActivity, options?: SyncOptions): Promise<void> {
    try {
      if (!this.authService.isLoggedIn()) return;

      this.isSyncing.set(true);
      if (options?.showSyncingSnackbar) {
        this.snackBar.open('Sync started', undefined, { duration: 2000 });
      }
      console.debug('Sync started');

      const failures = await this.executeSyncPhases(lastActivity, options);
      reportSyncFinished(this.snackBar, failures, options);
    } catch (error) {
      onError(error, this.snackBar);
    } finally {
      this.endSync();
    }
  }

  async syncNew(options?: SyncOptions): Promise<void> {
    if (!this.authService.isLoggedIn()) return;

    let handedOffToSync = false;
    this.beginSync(ALL_SYNC_TARGETS);
    try {
      const lastActivity = await this.fetchLastActivity();
      handedOffToSync = true;
      void this.sync(lastActivity, options);
    } finally {
      if (!handedOffToSync) this.endSync();
    }
  }

  async syncAll(options?: SyncOptions): Promise<void> {
    if (!this.authService.isLoggedIn()) return;

    this.beginSync(ALL_SYNC_TARGETS);
    try {
      if (this.queryPersistence) {
        await this.queryPersistence.clearCache();
      } else {
        await this.queryClient.cancelQueries();
        this.queryClient.clear();
      }

      this.steps.resetSubjects();
      const lastActivity = await this.fetchLastActivity();
      await this.sync(lastActivity, { ...options, force: true });
    } finally {
      this.endSync();
    }
  }

  syncShowTranslation(showId: number, language: string, options?: SyncOptions): Promise<void> {
    return this.steps.syncShowTranslation(showId, language, options);
  }

  syncEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    language: string,
    options?: SyncEpisodeOptions,
  ): Promise<void> {
    return this.steps.syncEpisode(showIdTrakt, seasonNumber, episodeNumber, language, options);
  }

  private subscribeToLoginSync(): void {
    toObservable(this.authService.isLoggedIn, { injector: this.injector })
      .pipe(
        delay(100),
        switchMap((isLoggedIn) => this.handleLoginStateChange(isLoggedIn)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (lastActivity: LastActivity | undefined) => {
          if (lastActivity) void this.sync(lastActivity);
        },
        error: (error) =>
          onError(error, this.snackBar, undefined, 'An error occurred while fetching trakt'),
      });
  }

  private handleLoginStateChange(isLoggedIn: boolean): Observable<LastActivity | undefined> {
    const wasLoggedIn = this.previousLoggedIn ?? isLoggedIn;
    this.previousLoggedIn = isLoggedIn;

    if (!isLoggedIn) {
      this.loginSyncSettled.set(false);
      if (wasLoggedIn) this.steps.resetSubjects();
      return of(undefined);
    }

    if (getQueryParameter('sync') === '0') {
      this.loginSyncSettled.set(true);
      return of(undefined);
    }

    const restore$ = this.queryPersistence
      ? from(this.queryPersistence.whenRestored())
      : of(undefined);

    return restore$.pipe(switchMap(() => this.triggerLoginActivityFetch()));
  }

  private triggerLoginActivityFetch(): Observable<LastActivity | undefined> {
    const needsSync = shouldSyncOnLogin(
      this.configService.config.signal().lastFetchedAt.sync,
      this.showService.hasShowsWatchedCache(),
    );
    if (this.isSyncing() || !needsSync) {
      this.loginSyncSettled.set(true);
      return of(undefined);
    }

    let handedOffToSync = false;
    this.beginSync(ALL_SYNC_TARGETS);
    this.loginSyncSettled.set(true);

    return from(this.fetchLastActivity()).pipe(
      tap(() => {
        handedOffToSync = true;
      }),
      catchError((error) => {
        onError(error, this.snackBar, undefined, 'An error occurred while fetching trakt');
        return of(undefined);
      }),
      finalize(() => {
        if (!handedOffToSync) this.endSync();
      }),
    );
  }

  private async executeSyncPhases(
    lastActivity: LastActivity | undefined,
    options: SyncOptions | undefined,
  ): Promise<SyncFailures> {
    const failures: SyncFailures = { blocking: 0, items: 0 };
    const localLastActivity = this.queryClient.getQueryData<LastActivity>(queryKeys.lastActivity());
    const syncAll = !localLastActivity || Boolean(options?.force);
    const optionsInternal: SyncOptions = { ...options };

    const bulkStage = createStageCollector();
    const { tasks, diff } = this.steps.planBulkSync(
      syncAll,
      lastActivity,
      localLastActivity,
      bulkStage.stage,
    );

    this.activeTargets.set(this.steps.computeActiveTargets(syncAll, Boolean(lastActivity), diff));

    collectSyncFailures(failures, await runSyncStep(tasks, '1/5'));
    bulkStage.flush();
    this.activeTargets.update((current) => removeSyncTargets(current, ['watchlist', 'lists']));

    const detailStage = createStageCollector();
    const detailTasks = [
      this.steps.syncShowsProgress({ stage: detailStage.stage }),
      this.steps.syncShowsTranslations(optionsInternal),
      this.steps.syncListItems({ ...optionsInternal, force: diff.lists }),
    ];
    collectSyncFailures(failures, await runSyncStep(detailTasks, '2/5'));
    detailStage.flush();
    this.activeTargets.update((current) => removeSyncTargets(current, ['progress', 'listItems']));

    collectSyncFailures(
      failures,
      await runSyncStep([this.steps.syncShowsNextEpisodes(optionsInternal)], '3/5'),
    );
    this.steps.reconcileEpisodesAfterSync();
    collectSyncFailures(failures, await runSyncStep([this.steps.removeUnused()], '4/5'));

    completeSyncBookkeeping({
      queryClient: this.queryClient,
      config: this.configService.config,
      lastActivity,
      syncAll,
      episodesWatchedChanged: diff.showsWatched || syncAll,
      failures,
    });
    return failures;
  }

  private beginSync(targets: ReadonlySet<SyncTarget>): void {
    this.isSyncing.set(true);
    this.activeTargets.set(targets);
  }

  private endSync(): void {
    this.activeTargets.set(EMPTY_SYNC_TARGETS);
    this.isSyncing.set(false);
  }
}
