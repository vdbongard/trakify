import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { queryOptions } from '@tanstack/angular-query';
import { fetchParsed } from '@core/http/fetch-parsed';
import { toUrl } from '@core/http/to-url';
import { API } from '@core/http/api';
import { queryKeys } from '@core/query/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@constants';
import type { TaggedQueryOptions } from '@type/Query';
import { type Stats, statsSchema } from '@type/trakt/user';

@Injectable({
  providedIn: 'root',
})
export class StatsApiService {
  private readonly http = inject(HttpClient);

  statsQueryOptions(): TaggedQueryOptions<Stats | null, ReturnType<typeof queryKeys.stats>> {
    return queryOptions({
      queryKey: queryKeys.stats(),
      queryFn: (): Promise<Stats | null> => this.fetchStats(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  fetchStats(userId = 'me'): Promise<Stats | null> {
    return fetchParsed(
      this.http.get<Stats | null>(toUrl(API.stats, [userId])),
      statsSchema.nullable(),
    );
  }
}
