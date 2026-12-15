import { inject, Injectable } from '@angular/core';
import { QueryClient } from '@tanstack/angular-query';
import { HISTORY_WARM_TIMEOUT_MS } from '@constants';
import { wait } from '@helper/wait';
import { HistoryApiService } from './history.api.service';

@Injectable({
  providedIn: 'root',
})
export class HistoryService {
  queryClient = inject(QueryClient);
  private readonly historyApi = inject(HistoryApiService);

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
