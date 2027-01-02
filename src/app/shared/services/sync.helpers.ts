import type { MatSnackBar } from '@angular/material/snack-bar';
import { notifyManager, type QueryClient } from '@tanstack/angular-query';
import { invalidateHistoryQuery } from '@helper/history';
import { sum } from '@helper/sum';
import { queryKeys } from '@shared/query-keys';
import type { StageCommit, SyncFailures, SyncOptions, SyncTarget } from '@type/Sync';
import type { LastActivity } from '@type/trakt/user';

export interface SyncActivityDiff {
  showsWatched: boolean;
  showsHidden: boolean;
  watchlist: boolean;
  lists: boolean;
}

export function diffLastActivity(remote: LastActivity, local: LastActivity): SyncActivityDiff {
  return {
    showsWatched: new Date(remote.episodes.watched_at) > new Date(local.episodes.watched_at),
    showsHidden: new Date(remote.shows.hidden_at) > new Date(local.shows.hidden_at),
    watchlist: new Date(remote.watchlist.updated_at) > new Date(local.watchlist.updated_at),
    lists: new Date(remote.lists.updated_at) > new Date(local.lists.updated_at),
  };
}

export function computeActiveSyncTargets(flags: SyncTargetFlags): Set<SyncTarget> {
  const { syncAll, hasLastActivity, diff } = flags;
  const willSyncWatched = shouldSyncDomain(
    syncAll,
    hasLastActivity,
    diff.showsWatched,
    flags.hasShowsWatchedCache,
  );
  const willSyncHidden = shouldSyncDomain(
    syncAll,
    hasLastActivity,
    diff.showsHidden,
    flags.hasShowsHiddenCache,
  );
  const willSyncProgress = willSyncWatched || willSyncHidden || flags.hasShowsWatchedEntries;
  const willSyncWatchlist = shouldSyncDomain(
    syncAll,
    hasLastActivity,
    diff.watchlist,
    flags.hasCachedWatchlist,
  );
  const willSyncLists = shouldSyncDomain(
    syncAll,
    hasLastActivity,
    diff.lists,
    flags.hasCachedLists,
  );
  const willSyncListItems = syncAll || diff.lists;

  const targets = new Set<SyncTarget>();
  if (willSyncProgress) targets.add('progress');
  if (willSyncWatchlist) targets.add('watchlist');
  if (willSyncLists) targets.add('lists');
  if (willSyncListItems) targets.add('listItems');
  return targets;
}

export function createStageCollector(): StageCollector {
  const commits: (() => void)[] = [];
  return {
    stage: (commit): void => {
      commits.push(commit);
    },
    flush: (): void => {
      if (commits.length === 0) return;
      notifyManager.batch(() => {
        for (const commit of commits) {
          commit();
        }
      });
    },
  };
}

export function collectSyncFailures(total: SyncFailures, stepFailures: SyncFailures): void {
  total.blocking += stepFailures.blocking;
  total.items += stepFailures.items;
}

export async function runSyncStep(
  promises: Promise<void | number>[],
  stepLabel: string,
): Promise<SyncFailures> {
  const failures = await runSyncBatch(promises);
  console.debug(`Sync ${stepLabel}`);
  return failures;
}

export function runIsolated(promises: Promise<unknown>[]): Promise<number> {
  return Promise.all(
    promises.map((promise) =>
      promise.then(
        () => 0,
        () => 1,
      ),
    ),
  ).then((counts) => sum(counts));
}

export function completeSyncBookkeeping(options: SyncCompletionOptions): void {
  const { queryClient, config, lastActivity, syncAll, episodesWatchedChanged, failures } = options;
  if (failures.blocking > 0) return;

  notifyManager.batch(() => {
    if (episodesWatchedChanged) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.stats() });
      invalidateHistoryQuery(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.showProgresses() });
    }

    if (lastActivity && failures.items === 0) {
      queryClient.setQueryData(queryKeys.lastActivity(), lastActivity);
    }
  });

  const lastFetchedAt = config.signal().lastFetchedAt;
  const currentDateString = new Date().toISOString();
  lastFetchedAt.sync = currentDateString;
  if (syncAll) {
    lastFetchedAt.progress = currentDateString;
    lastFetchedAt.episodes = currentDateString;
  }
  config.sync();
}

export function reportSyncFinished(
  snackBar: MatSnackBar,
  failures: SyncFailures,
  options?: SyncOptions,
): void {
  const failedSyncCount = failures.blocking + failures.items;
  if (options?.showSyncingSnackbar) {
    snackBar.open(
      failedSyncCount > 0
        ? `Synced, ${failedSyncCount} failed - will retry next sync`
        : 'Sync complete',
      undefined,
      { duration: 2000 },
    );
  }
  console.debug(failedSyncCount > 0 ? `Synced, ${failedSyncCount} failed` : 'Sync complete');
}

export function removeSyncTargets(
  current: ReadonlySet<SyncTarget>,
  settled: readonly SyncTarget[],
): ReadonlySet<SyncTarget> {
  if (!settled.some((target) => current.has(target))) return current;
  const next = new Set(current);
  for (const target of settled) next.delete(target);
  return next;
}

interface SyncTargetFlags {
  syncAll: boolean;
  hasLastActivity: boolean;
  diff: SyncActivityDiff;
  hasShowsWatchedCache: boolean;
  hasShowsHiddenCache: boolean;
  hasShowsWatchedEntries: boolean;
  hasCachedWatchlist: boolean;
  hasCachedLists: boolean;
}

interface StageCollector {
  stage: StageCommit;
  flush: () => void;
}

function shouldSyncDomain(
  syncAll: boolean,
  hasLastActivity: boolean,
  changed: boolean,
  hasCache: boolean,
): boolean {
  return syncAll || (hasLastActivity && (changed || !hasCache));
}

async function runSyncBatch(promises: Promise<void | number>[]): Promise<SyncFailures> {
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

interface SyncCompletionOptions {
  queryClient: QueryClient;
  config: {
    signal: () => {
      lastFetchedAt: {
        sync: string | null;
        progress?: string | null;
        episodes?: string | null;
      };
    };
    sync: () => void;
  };
  lastActivity: LastActivity | undefined;
  syncAll: boolean;
  episodesWatchedChanged: boolean;
  failures: SyncFailures;
}
