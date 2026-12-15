import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { queryOptions } from '@tanstack/angular-query';
import { fetchParsed } from '@helper/fetchParsed';
import { toUrl } from '@helper/toUrl';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import type { TaggedQueryOptions } from '@type/Query';
import { type Stats, statsSchema } from '@type/Trakt';

@Injectable({
  providedIn: 'root',
})
export class StatsApiService {
  http = inject(HttpClient);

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
