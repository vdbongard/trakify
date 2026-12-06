import { inject, Injectable } from '@angular/core';
import { fetchParsed } from '@helper/fetchParsed';
import { type Stats, statsSchema } from '@type/Trakt';
import { toUrl } from '@helper/toUrl';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import { HttpClient } from '@angular/common/http';

export interface StatsQueryOptions {
  queryKey: ReturnType<typeof queryKeys.stats>;
  queryFn: () => Promise<Stats | null>;
  staleTime: number;
  gcTime: number;
  refetchOnWindowFocus: boolean;
  meta: { persist: true };
}

@Injectable({
  providedIn: 'root',
})
export class StatsApiService {
  http = inject(HttpClient);

  statsQueryOptions(): StatsQueryOptions {
    return {
      queryKey: queryKeys.stats(),
      queryFn: (): Promise<Stats | null> => this.fetchStats(),
      ...TIER_1_QUERY_DEFAULTS,
    };
  }

  fetchStats(userId = 'me'): Promise<Stats | null> {
    return fetchParsed(
      this.http.get<Stats | null>(toUrl(API.stats, [userId])),
      statsSchema.nullable(),
    );
  }
}
