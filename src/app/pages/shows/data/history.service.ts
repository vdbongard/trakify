import { inject, Injectable } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { HISTORY_WARM_TIMEOUT_MS } from '@constants';
import { cachedHistoryFirstPage } from '@helper/history';
import { wait } from '@helper/wait';
import { QueryPersistenceService } from '@services/query-persistence.service';
import { HistoryApiService } from './history.api.service';

@Injectable({
  providedIn: 'root',
})
export class HistoryService {
  queryClient = inject(QueryClient);
  private readonly historyApi = inject(HistoryApiService);
  private readonly queryPersistence = inject(QueryPersistenceService, { optional: true });

  async prefetchFirstPage(): Promise<void> {
    await this.queryPersistence?.whenRestored();
    await this.queryClient.prefetchInfiniteQuery(this.historyApi.playsQueryOptions());
    await this.historyApi.warmPlaysMetadata(cachedHistoryFirstPage(this.queryClient));
  }

  async warmFirstPage(language: string): Promise<void> {
    await Promise.race([this.loadFirstPage(language), wait(HISTORY_WARM_TIMEOUT_MS)]).catch(
      () => undefined,
    );
  }

  private async loadFirstPage(language: string): Promise<void> {
    const plays = await this.queryClient.infiniteQuery({
      ...this.historyApi.playsQueryOptions(),
      staleTime: 'static',
    });
    await this.historyApi.warmPlaysMetadata(plays.pages[0] ?? [], language);
  }
}
