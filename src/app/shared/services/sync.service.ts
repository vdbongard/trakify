import { computed, inject, Injectable, Injector, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { toObservable } from '@angular/core/rxjs-interop';
import { notifyManager, QueryClient } from '@tanstack/angular-query';
import { catchError, delay, finalize, from, Observable, of, switchMap, tap } from 'rxjs';
import { fetchParsed } from '@helper/fetchParsed';
import { sum } from '@helper/sum';
import { onError } from '@helper/error';
import { shouldSyncOnLogin } from '@helper/sync';
import { getQueryParameter } from '@helper/getQueryParameter';
import { TmdbService } from '../../pages/shows/data/tmdb.service';
import { ConfigService } from './config.service';
import { ShowService } from '../../pages/shows/data/show.service';
import { AuthService } from './auth.service';
import { ListService } from '../../pages/lists/data/list.service';
import { EpisodeService } from '../../pages/shows/data/episode.service';
import { isDefaultLanguage, TranslationService } from '../../pages/shows/data/translation.service';
import { invalidateHistoryQuery } from '../../pages/shows/data/history.service';
import type { LastActivity } from '@type/Trakt';
import { lastActivitySchema } from '@type/Trakt';
import type { WatchlistItem } from '@type/TraktList';
import type { StageCommit, StageSyncOptions, SyncOptions, SyncTarget } from '@type/Sync';
import { API } from '../api';
import { queryKeys } from '@shared/query-keys';
import {
  cleanupLegacyServerCacheStorage,
  type PersistenceTier,
  TIER_1_QUERY_DEFAULTS,
} from '@shared/query-persistence';
import { QueryPersistenceService } from '@services/query-persistence.service';

const ALL_SYNC_TARGETS: ReadonlySet<SyncTarget> = new Set([
  'progress',
  'watchlist',
  'lists',
  'listItems',
]);
const EMPTY_SYNC_TARGETS: ReadonlySet<SyncTarget> = new Set();

interface SyncFailures {
  blocking: number;
  items: number;
}

type SyncEpisodeOptions = SyncOptions & { tier?: PersistenceTier };

@Injectable({
  providedIn: 'root',
})
export class SyncService {
  http = inject(HttpClient);
  tmdbService = inject(TmdbService);
  showService = inject(ShowService);
  configService = inject(ConfigService);
  authService = inject(AuthService);
  snackBar = inject(MatSnackBar);
  listService = inject(ListService);
  episodeService = inject(EpisodeService);
  translationService = inject(TranslationService);
  queryClient = inject(QueryClient);
  queryPersistence = inject(QueryPersistenceService, { optional: true });
  injector = inject(Injector);

  isSyncing = signal(false);

  private readonly activeTargets = signal<ReadonlySet<SyncTarget>>(EMPTY_SYNC_TARGETS);
  private readonly loginSyncSettled = signal(false);

  private readonly isLoginSyncScheduled = computed<boolean>(() => {
    const isAuthenticated =
      this.authService.isLoggedIn() || (this.authService.isRefreshing?.() ?? false);
    if (!isAuthenticated) return false;
    if (this.loginSyncSettled()) return false;
    if (getQueryParameter('sync') === '0') return false;
    if (this.queryPersistence?.isRestoring?.()) return true;
    return this.shouldRunLoginSync();
  });

  readonly pendingTargets = computed<ReadonlySet<SyncTarget>>(() => {
    const active = this.activeTargets();
    if (active.size > 0) return active;
    if (this.isLoginSyncScheduled()) return ALL_SYNC_TARGETS;
    return EMPTY_SYNC_TARGETS;
  });

  private previousLoggedIn: boolean | undefined;

  constructor() {
    this.queryClient.setQueryDefaults(queryKeys.lastActivity(), TIER_1_QUERY_DEFAULTS);
    cleanupLegacyServerCacheStorage();

    toObservable(this.authService.isLoggedIn, { injector: this.injector })
      .pipe(
        delay(100),
        switchMap((isLoggedIn): Observable<LastActivity | undefined> => {
          const wasLoggedIn = this.previousLoggedIn ?? isLoggedIn;
          this.previousLoggedIn = isLoggedIn;

          if (!isLoggedIn) {
            this.loginSyncSettled.set(false);
            if (wasLoggedIn) this.resetSubjects();
            return of(undefined);
          }

          const withoutSync = getQueryParameter('sync') === '0';
          if (withoutSync) {
            this.loginSyncSettled.set(true);
            return of(undefined);
          }

          const restore$ = this.queryPersistence
            ? from(this.queryPersistence.whenRestored())
            : of(undefined);

          return restore$.pipe(
            switchMap(() => {
              if (this.isSyncing() || !this.shouldRunLoginSync()) {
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
                  onError(
                    error,
                    this.snackBar,
                    undefined,
                    'An error occurred while fetching trakt',
                  );
                  return of(undefined);
                }),
                finalize(() => {
                  if (!handedOffToSync) {
                    this.endSync();
                  }
                }),
              );
            }),
          );
        }),
      )
      .subscribe({
        next: (lastActivity: LastActivity | undefined) => {
          if (!lastActivity) return;
          void this.sync(lastActivity);
        },
        error: (error) =>
          onError(error, this.snackBar, undefined, 'An error occurred while fetching trakt'),
      });
  }

  private shouldRunLoginSync(): boolean {
    const lastSyncedAt = this.configService.config.s().lastFetchedAt.sync;
    const hasCachedData = this.showService.hasShowsWatchedCache();
    return shouldSyncOnLogin(lastSyncedAt, hasCachedData);
  }

  private beginSync(targets: ReadonlySet<SyncTarget>): void {
    this.isSyncing.set(true);
    this.activeTargets.set(targets);
  }

  private endSync(): void {
    this.activeTargets.set(EMPTY_SYNC_TARGETS);
    this.isSyncing.set(false);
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

      const tasks: Promise<void | number>[] = [];
      const failures: SyncFailures = { blocking: 0, items: 0 };

      const localLastActivity = this.queryClient.getQueryData<LastActivity>(
        queryKeys.lastActivity(),
      );
      const forceSync = options?.force;
      const syncAll = !localLastActivity || forceSync;
      const optionsInternal: SyncOptions = { ...options };

      const bulkCommits: (() => void)[] = [];
      const stageBulk: StageCommit = (commit) => {
        bulkCommits.push(commit);
      };

      let isListLater = syncAll;
      let isShowWatchedLater = false;
      let isShowHiddenLater = false;
      let isWatchlistLater = false;

      if (syncAll) {
        tasks.push(
          this.showService.syncShowsWatched({ stage: stageBulk }).then(() => undefined),
          this.showService.syncShowsHidden({ stage: stageBulk }).then(() => undefined),
          this.listService.syncWatchlist({ stage: stageBulk }),
          this.listService.syncLists({ stage: stageBulk }),
        );
      } else if (lastActivity) {
        isShowWatchedLater =
          new Date(lastActivity.episodes.watched_at) >
          new Date(localLastActivity.episodes.watched_at);

        if (isShowWatchedLater) {
          tasks.push(this.showService.syncShowsWatched({ stage: stageBulk }).then(() => undefined));
        }

        isShowHiddenLater =
          new Date(lastActivity.shows.hidden_at) > new Date(localLastActivity.shows.hidden_at);

        if (isShowHiddenLater) {
          tasks.push(this.showService.syncShowsHidden({ stage: stageBulk }).then(() => undefined));
        }

        isWatchlistLater =
          new Date(lastActivity.watchlist.updated_at) >
          new Date(localLastActivity.watchlist.updated_at);

        if (isWatchlistLater) {
          tasks.push(this.listService.syncWatchlist({ stage: stageBulk }));
        }

        isListLater =
          new Date(lastActivity.lists.updated_at) > new Date(localLastActivity.lists.updated_at);

        if (isListLater) {
          tasks.push(this.listService.syncLists({ stage: stageBulk }));
        }

        tasks.push(
          ...this.syncEmpty(
            {
              showsWatched: isShowWatchedLater,
              showsHidden: isShowHiddenLater,
              watchlist: isWatchlistLater,
              lists: isListLater,
            },
            stageBulk,
          ),
        );
      }

      const willSyncWatched =
        Boolean(syncAll) ||
        (Boolean(lastActivity) && (isShowWatchedLater || !this.showService.hasShowsWatchedCache()));
      const willSyncHidden =
        Boolean(syncAll) ||
        (Boolean(lastActivity) && (isShowHiddenLater || !this.showService.hasShowsHiddenCache()));
      const willSyncProgress =
        willSyncWatched || willSyncHidden || this.showService.showsWatched().length > 0;
      const willSyncWatchlist =
        Boolean(syncAll) ||
        (Boolean(lastActivity) && (isWatchlistLater || !this.listService.hasCachedWatchlist()));
      const willSyncLists =
        Boolean(syncAll) ||
        (Boolean(lastActivity) && (isListLater || !this.listService.hasCachedLists()));
      const willSyncListItems = Boolean(syncAll) || Boolean(isListLater);

      const targets = new Set<SyncTarget>();
      if (willSyncProgress) targets.add('progress');
      if (willSyncWatchlist) targets.add('watchlist');
      if (willSyncLists) targets.add('lists');
      if (willSyncListItems) targets.add('listItems');
      this.activeTargets.set(targets);

      this.collectFailures(failures, await this.runSyncStep(tasks, '1/5'));
      this.flushCommits(bulkCommits);
      this.clearTargets('watchlist', 'lists');

      const detailCommits: (() => void)[] = [];
      const stageDetail: StageCommit = (commit) => {
        detailCommits.push(commit);
      };

      this.collectFailures(
        failures,
        await this.runSyncStep(
          [
            this.syncShowsProgress({ stage: stageDetail }),
            this.syncShowsTranslations(optionsInternal),
            this.syncListItems({ ...optionsInternal, force: isListLater }),
          ],
          '2/5',
        ),
      );
      this.flushCommits(detailCommits);
      this.clearTargets('progress', 'listItems');

      this.collectFailures(
        failures,
        await this.runSyncStep([this.syncShowsNextEpisodes(optionsInternal)], '3/5'),
      );

      this.episodeService.addMissingShowProgress();

      this.collectFailures(failures, await this.runSyncStep([this.removeUnused()], '4/5'));

      const episodesWatchedChanged = isShowWatchedLater || syncAll === true;
      this.completeSync(lastActivity, syncAll === true, episodesWatchedChanged, failures);

      const failedSyncCount = failures.blocking + failures.items;
      if (options?.showSyncingSnackbar) {
        this.snackBar.open(
          failedSyncCount > 0
            ? `Synced, ${failedSyncCount} failed - will retry next sync`
            : 'Sync complete',
          undefined,
          { duration: 2000 },
        );
      }
      console.debug(failedSyncCount > 0 ? `Synced, ${failedSyncCount} failed` : 'Sync complete');
    } catch (error) {
      onError(error, this.snackBar);
    } finally {
      this.endSync();
    }
  }

  private clearTargets(...settled: SyncTarget[]): void {
    const current = this.activeTargets();
    if (!settled.some((target) => current.has(target))) return;
    const next = new Set(current);
    for (const target of settled) {
      next.delete(target);
    }
    this.activeTargets.set(next);
  }

  private flushCommits(commits: (() => void)[]): void {
    if (commits.length === 0) return;
    notifyManager.batch(() => {
      for (const commit of commits) {
        commit();
      }
    });
  }

  private collectFailures(total: SyncFailures, stepFailures: SyncFailures): void {
    total.blocking += stepFailures.blocking;
    total.items += stepFailures.items;
  }

  private async runSyncBatch(promises: Promise<void | number>[]): Promise<SyncFailures> {
    if (promises.length === 0) return { blocking: 0, items: 0 };

    const results = await Promise.allSettled(promises);

    const failures: SyncFailures = { blocking: 0, items: 0 };
    for (const result of results) {
      if (result.status === 'rejected') {
        failures.blocking += 1;
      } else if (typeof result.value === 'number') {
        failures.items += result.value;
      }
    }
    return failures;
  }

  private async runSyncStep(
    promises: Promise<void | number>[],
    stepLabel: string,
  ): Promise<SyncFailures> {
    const failures = await this.runSyncBatch(promises);
    console.debug(`Sync ${stepLabel}`);
    return failures;
  }

  private completeSync(
    lastActivity: LastActivity | undefined,
    syncAll: boolean,
    episodesWatchedChanged: boolean,
    failures: SyncFailures,
  ): void {
    if (failures.blocking > 0) return;

    notifyManager.batch(() => {
      if (episodesWatchedChanged) {
        void this.queryClient.invalidateQueries({ queryKey: queryKeys.stats() });
        invalidateHistoryQuery(this.queryClient);
        void this.queryClient.invalidateQueries({ queryKey: queryKeys.showProgresses() });
      }

      if (lastActivity && failures.items === 0) {
        this.queryClient.setQueryData(queryKeys.lastActivity(), lastActivity);
      }
    });

    const lastFetchedAt = this.configService.config.s().lastFetchedAt;
    const currentDateString = new Date().toISOString();
    lastFetchedAt.sync = currentDateString;

    if (syncAll) {
      lastFetchedAt.progress = currentDateString;
      lastFetchedAt.episodes = currentDateString;
    }

    this.configService.config.sync();
  }

  private isolateFailures(syncable: Promise<unknown>): Promise<number> {
    return syncable.then(
      () => 0,
      () => 1,
    );
  }

  private runIsolated(promises: Promise<unknown>[]): Promise<number> {
    return Promise.all(promises.map((promise) => this.isolateFailures(promise))).then((counts) =>
      sum(counts),
    );
  }

  removeUnused(): Promise<void> {
    const shows = this.showService.shows();
    const showsTraktIds = shows.map((show) => show.ids.trakt);
    const watchlistTraktIds = this.listService.watchlist().map((item) => item.show.ids.trakt);

    notifyManager.batch(() => {
      this.translationService.removeOrphanedTranslations(showsTraktIds);
      this.episodeService.removeOrphanedEpisodes(showsTraktIds, watchlistTraktIds);
      this.showService.removeOrphanedProgress(showsTraktIds);
    });
    return Promise.resolve();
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
      if (!handedOffToSync) {
        this.endSync();
      }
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

      this.resetSubjects();

      const lastActivity = await this.fetchLastActivity();
      await this.sync(lastActivity, { ...options, force: true });
    } finally {
      this.endSync();
    }
  }

  resetSubjects(): void {
    notifyManager.batch(() => {
      this.showService.clearCache();
      this.translationService.clearCache();
      this.episodeService.clearCache();
      this.tmdbService.clearCache();
      this.listService.clearCache();
      this.queryClient.removeQueries({ queryKey: queryKeys.lastActivity() });
      this.queryClient.removeQueries({ queryKey: queryKeys.stats() });
      this.queryClient.removeQueries({ queryKey: queryKeys.history() });
    });
  }

  syncEmpty(
    exclude: {
      showsWatched?: boolean;
      showsHidden?: boolean;
      watchlist?: boolean;
      lists?: boolean;
    } = {},
    stage?: StageCommit,
  ): Promise<void>[] {
    const tasks: Promise<void>[] = [];
    const stageOptions = stage ? { stage } : undefined;
    if (!exclude.showsWatched && !this.showService.hasShowsWatchedCache()) {
      tasks.push(this.showService.syncShowsWatched(stageOptions).then(() => undefined));
    }
    if (!exclude.showsHidden && !this.showService.hasShowsHiddenCache()) {
      tasks.push(this.showService.syncShowsHidden(stageOptions).then(() => undefined));
    }
    if (!exclude.watchlist && !this.listService.hasCachedWatchlist()) {
      tasks.push(this.listService.syncWatchlist(stageOptions));
    }
    if (!exclude.lists && !this.listService.hasCachedLists()) {
      tasks.push(this.listService.syncLists(stageOptions));
    }
    return tasks;
  }

  async syncShowsProgress(options?: StageSyncOptions): Promise<void> {
    await this.showService.syncShowsProgress(options);
  }

  async syncShowsTranslations(options?: SyncOptions): Promise<number> {
    const language = this.configService.config.s().language;
    this.translationService.evictOutdatedTranslations(language);
    if (isDefaultLanguage(language)) return 0;
    const shows = this.showService.shows();
    return this.runIsolated(
      shows.map((show) => this.syncShowTranslation(show.ids.trakt, language, options)),
    );
  }

  syncShowTranslation(showId: number, language: string, options?: SyncOptions): Promise<void> {
    return !isDefaultLanguage(language)
      ? this.translationService
          .ensureShowTranslation(showId, { language, force: options?.force })
          .then(() => undefined)
      : Promise.resolve();
  }

  async syncListItems(options?: SyncOptions): Promise<number> {
    const lists = this.listService.lists();
    return this.runIsolated(
      lists.map((list) =>
        this.listService.syncListItems(list.ids.trakt, { force: options?.force }),
      ),
    );
  }

  async syncShowsNextEpisodes(options?: SyncOptions): Promise<number> {
    const language = this.configService.config.s().language;

    const showsProgress = this.showService.showsProgressOverview();
    const nextEpisodes = isDefaultLanguage(language)
      ? []
      : Object.entries(showsProgress).flatMap(([traktShowId, showProgress]) => {
          const nextEpisode = showProgress?.next_episode;
          if (!nextEpisode) return [];
          const showId = parseInt(traktShowId);
          this.translationService.evictStaleEpisodeTranslations(
            showId,
            nextEpisode.season,
            nextEpisode.number,
            language,
          );
          return [
            this.translationService
              .ensureEpisodeTranslation(showId, nextEpisode.season, nextEpisode.number, {
                language,
                force: options?.force,
              })
              .then(() => undefined),
          ];
        });

    const watchlistItems = this.listService.watchlist();
    const watchlistEpisodes = watchlistItems.map((watchlistItem) =>
      this.syncWatchlistEpisode(watchlistItem.show, language, options),
    );

    const [nextEpisodesFailed, watchlistEpisodesFailed] = await Promise.all([
      this.runIsolated(nextEpisodes),
      this.runIsolated(watchlistEpisodes),
    ]);
    return nextEpisodesFailed + watchlistEpisodesFailed;
  }

  syncWatchlistEpisode(
    show: WatchlistItem['show'],
    language: string,
    options?: SyncOptions,
  ): Promise<void> {
    if (show.aired_episodes === 0) return Promise.resolve();

    return this.syncEpisode(show.ids.trakt, 1, 1, language, { ...options, tier: 1 });
  }

  async syncEpisode(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    language: string,
    options?: SyncEpisodeOptions,
  ): Promise<void> {
    const shows = this.showService.shows();
    const tasks: Promise<void>[] = [];
    const show = shows.find((show) => show.ids.trakt === showIdTrakt);

    tasks.push(
      this.episodeService.syncEpisode(showIdTrakt, seasonNumber, episodeNumber, {
        force: options?.force,
        ...(options?.tier !== undefined ? { tier: options.tier } : {}),
      }),
    );

    const tmdbId = show?.ids.tmdb;
    if (tmdbId) {
      tasks.push(
        this.tmdbService.syncTmdbEpisode(tmdbId, seasonNumber, episodeNumber, {
          force: options?.force,
        }),
      );
    }

    if (!isDefaultLanguage(language)) {
      tasks.push(
        this.translationService
          .ensureEpisodeTranslation(showIdTrakt, seasonNumber, episodeNumber, {
            language,
            force: options?.force,
          })
          .then(() => undefined),
      );
    }

    await Promise.all(tasks);
  }
}
