import { inject, Injectable } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { HISTORY_WARM_TIMEOUT_MS } from '@constants';
import { cachedHistoryFirstPage } from '@core/data/episodes/history-cache.helpers';
import { wait } from './wait';
import { QueryPersistenceService } from '@core/query/query-persistence.service';
import { queryKeys } from '@core/query/query-keys';
import { HistoryApiService } from './history.api.service';

@Injectable({
  providedIn: 'root',
})
export class HistoryService {
  private readonly queryClient = inject(QueryClient);
  private readonly historyApi = inject(HistoryApiService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });

  private inFlightPrefetch?: Promise<void>;

  prefetchFirstPage(): Promise<void> {
    if (this.inFlightPrefetch) return this.inFlightPrefetch;
    this.inFlightPrefetch = this.runPrefetchFirstPage().finally(() => {
      this.inFlightPrefetch = undefined;
    });
    return this.inFlightPrefetch;
  }

  async warmFirstPage(language: string): Promise<void> {
    await Promise.race([this.loadFirstPage(language), wait(HISTORY_WARM_TIMEOUT_MS)]).catch(
      () => undefined,
    );
  }

  private async runPrefetchFirstPage(): Promise<void> {
    await this.queryPersistence?.whenRestored();
    const state = this.queryClient.getQueryState(queryKeys.history());
    if (!state || state.data === undefined || state.isInvalidated) {
      await this.queryClient.prefetchInfiniteQuery(this.historyApi.playsQueryOptions());
      return;
    }
    await this.historyApi.warmPlaysMetadata(cachedHistoryFirstPage(this.queryClient));
  }

  private async loadFirstPage(language: string): Promise<void> {
    const plays = await this.queryClient.infiniteQuery({
      ...this.historyApi.playsQueryOptions(),
      staleTime: 'static',
    });
    await this.historyApi.warmPlaysMetadata(plays.pages[0] ?? [], language);
  }
}
