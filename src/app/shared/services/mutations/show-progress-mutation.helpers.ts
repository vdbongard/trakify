import type { MatSnackBar } from '@angular/material/snack-bar';
import type { QueryClient } from '@tanstack/angular-query';
import { onError } from '@helper/error';
import { invalidateHistoryQuery } from '@helper/history';
import { isLastShowProgressMutation } from '@helper/mutationScope';
import {
  type ArrayItemSnapshot,
  restoreArrayItem,
  restoreMapEntry,
  snapshotMapEntry,
} from '@helper/queryCache';
import { setTimeoutMin } from '@helper/setTimeoutMin';
import { SNACK_BAR_MIN_DURATION_MS } from '@constants';
import { queryKeys } from '@shared/query-keys';
import type { ShowProgress, ShowProgressCompact } from '@type/trakt/progress';
import type { ShowWatched } from '@type/trakt/show';
import type { WatchlistItem } from '@type/TraktList';
import type { ShowProgressSnapshots, SnackBarHandle } from '@services/execute.types';

export function openProgressSnackBar(snackBar: MatSnackBar, message: string): SnackBarHandle {
  return {
    ref: snackBar.open(message),
    timeStart: new Date(),
  };
}

export function dismissSnackBar(handle: SnackBarHandle | undefined): void {
  if (!handle) return;
  setTimeoutMin(() => handle.ref.dismiss(), handle.timeStart, SNACK_BAR_MIN_DURATION_MS);
}

export function invalidateHistoryAndStats(client: QueryClient): void {
  invalidateHistoryQuery(client);
  void client.invalidateQueries({ queryKey: queryKeys.stats() });
}

export async function cancelShowProgressQueries(
  client: QueryClient,
  showId: number,
  extraQueryKeys: readonly (readonly unknown[])[] = [],
): Promise<void> {
  await Promise.all([
    client.cancelQueries({ queryKey: queryKeys.showsProgressOverview() }),
    client.cancelQueries({ queryKey: queryKeys.showProgress(showId) }),
    ...extraQueryKeys.map((queryKey) => client.cancelQueries({ queryKey })),
  ]);
}

export function snapshotShowProgress(client: QueryClient, showId: number): ShowProgressSnapshots {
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

export function markShowProgressStale(client: QueryClient, showId: number): void {
  void client.invalidateQueries({
    queryKey: queryKeys.showsProgressOverview(),
    refetchType: 'none',
  });
  void client.invalidateQueries({
    queryKey: queryKeys.showProgress(showId),
    refetchType: 'none',
  });
}

export function restoreShowWatchedAndWatchlist(
  client: QueryClient,
  showId: number,
  snapshots:
    | {
        previousWatched?: ArrayItemSnapshot<ShowWatched>;
        previousWatchlist?: ArrayItemSnapshot<WatchlistItem>;
      }
    | undefined,
): void {
  restoreArrayItem<ShowWatched>(
    client,
    queryKeys.showsWatched(),
    snapshots?.previousWatched,
    (item) => item.show.ids.trakt === showId,
  );
  restoreArrayItem<WatchlistItem>(
    client,
    queryKeys.watchlist(),
    snapshots?.previousWatchlist,
    (item) => item.show.ids.trakt === showId,
  );
}

export function handleShowProgressError(
  client: QueryClient,
  showId: number,
  snapshots: ShowProgressSnapshots | undefined,
  restoreExtras?: () => void,
): void {
  if (isLastShowProgressMutation(client, showId)) {
    restoreShowProgress(client, showId, snapshots);
    restoreExtras?.();
  } else {
    markShowProgressStale(client, showId);
  }
}

export async function settleShowProgress(
  client: QueryClient,
  showId: number,
  syncRequested: boolean,
  syncNew: () => Promise<void>,
  snackBar: MatSnackBar,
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
      await syncNew();
    } catch (error) {
      onError(error, snackBar);
    }
  }
}

export function createShowProgressMutationCallbacks<
  TVariables,
  TContext extends ShowProgressSnapshots,
>(options: {
  queryClient: QueryClient;
  snackBar: MatSnackBar;
  syncNew: () => Promise<void>;
  getShowId: (variables: TVariables) => number;
}): {
  onSuccess: (
    data: void,
    variables: TVariables,
    onMutateResult: TContext | undefined,
    context: { client: QueryClient },
  ) => void;
  onError: (
    error: Error,
    variables: TVariables,
    onMutateResult: TContext | undefined,
    context: { client: QueryClient },
  ) => void;
  onSettled: (
    data: void | undefined,
    error: Error | null,
    variables: TVariables,
    onMutateResult: TContext | undefined,
    context: { client: QueryClient },
  ) => Promise<void>;
} {
  return {
    onSuccess: (_data, variables, _onMutateResult, context): void => {
      const showId = options.getShowId(variables);
      invalidateHistoryAndStats(options.queryClient);
      if (!isLastShowProgressMutation(context.client, showId)) {
        markShowProgressStale(context.client, showId);
      }
    },
    onError: (error, variables, onMutateResult, context): void => {
      handleShowProgressError(context.client, options.getShowId(variables), onMutateResult);
      onError(error, options.snackBar);
    },
    onSettled: async (_data, error, variables, _onMutateResult, context): Promise<void> => {
      await settleShowProgress(
        context.client,
        options.getShowId(variables),
        !error,
        options.syncNew,
        options.snackBar,
      );
    },
  };
}

function restoreShowProgress(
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
