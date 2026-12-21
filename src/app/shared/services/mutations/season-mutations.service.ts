import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { mutationOptions, QueryClient } from '@tanstack/angular-query';
import { firstValueFrom } from 'rxjs';
import { SyncService } from '@services/sync.service';
import { onError } from '@helper/error';
import { isLastShowProgressMutation } from '@helper/mutationScope';
import { mutationKeys } from '@shared/query-keys';
import type { KeyedMutationOptions } from '@type/Query';
import { SeasonApiService } from '../../../pages/shows/data/season.api.service';
import { SeasonService } from '../../../pages/shows/data/season.service';
import { ShowProgressCacheService } from '../../../pages/shows/data/show-progress-cache.service';
import type {
  AddSeasonVariables,
  RemoveSeasonVariables,
  ShowProgressSnapshots,
} from '@services/execute.types';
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
export class SeasonMutationsService {
  private readonly showProgressCache = inject(ShowProgressCacheService);
  private readonly seasonService = inject(SeasonService);
  private readonly seasonApi = inject(SeasonApiService);
  private readonly syncService = inject(SyncService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly queryClient = inject(QueryClient);

  addSeasonMutationOptions(): KeyedMutationOptions<
    void,
    AddSeasonVariables,
    ShowProgressSnapshots
  > {
    return mutationOptions<void, Error, AddSeasonVariables, ShowProgressSnapshots>({
      mutationKey: mutationKeys.addSeason(),
      onMutate: async ({ seasonOrNumber, show }, context): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;
        await cancelShowProgressQueries(context.client, showId);
        const snapshots = snapshotShowProgress(context.client, showId);
        const seasonNumber =
          typeof seasonOrNumber === 'number' ? seasonOrNumber : seasonOrNumber.number;
        this.showProgressCache.markSeasonSeen(show, seasonNumber);
        return snapshots;
      },
      mutationFn: async ({ seasonOrNumber, show }): Promise<void> => {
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
      onSuccess: (_data, variables, _onMutateResult, context): void => {
        invalidateHistoryAndStats(this.queryClient);
        if (!isLastShowProgressMutation(context.client, variables.show.ids.trakt)) {
          markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (error, variables, onMutateResult, context): void => {
        handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, error, variables, _onMutateResult, context): Promise<void> => {
        await settleShowProgress(
          context.client,
          variables.show.ids.trakt,
          !error,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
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
      onMutate: async ({ season, show }, context): Promise<ShowProgressSnapshots> => {
        const showId = show.ids.trakt;
        await cancelShowProgressQueries(context.client, showId);
        const snapshots = snapshotShowProgress(context.client, showId);
        this.showProgressCache.unmarkSeasonSeen(show, season.number);
        return snapshots;
      },
      mutationFn: async ({ season }): Promise<void> => {
        const response = await firstValueFrom(this.seasonApi.removeSeason(season));
        if (response.not_found.seasons?.length > 0 || response.not_found.shows?.length > 0) {
          throw new Error('Show(s) not found');
        }
      },
      onSuccess: (_data, variables, _onMutateResult, context): void => {
        invalidateHistoryAndStats(this.queryClient);
        if (!isLastShowProgressMutation(context.client, variables.show.ids.trakt)) {
          markShowProgressStale(context.client, variables.show.ids.trakt);
        }
      },
      onError: (error, variables, onMutateResult, context): void => {
        handleShowProgressError(context.client, variables.show.ids.trakt, onMutateResult);
        onError(error, this.snackBar);
      },
      onSettled: async (_data, error, variables, _onMutateResult, context): Promise<void> => {
        await settleShowProgress(
          context.client,
          variables.show.ids.trakt,
          !error,
          () => this.syncService.syncNew(),
          this.snackBar,
        );
      },
    });
  }
}
