import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable } from 'rxjs';
import { queryOptions } from '@tanstack/angular-query';
import type { Show } from '@type/Trakt';
import type { List, ListItem, WatchlistItem } from '@type/TraktList';
import { listItemSchema, listSchema, watchlistItemSchema } from '@type/TraktList';
import type {
  AddToListResponse,
  AddToWatchlistResponse,
  RemoveFromListResponse,
  RemoveFromWatchlistResponse,
} from '@type/TraktResponse';
import type { TaggedQueryOptions } from '@type/Query';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import { TIER_1_QUERY_DEFAULTS } from '@shared/query-persistence';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';

@Injectable({
  providedIn: 'root',
})
export class ListApiService {
  private readonly http = inject(HttpClient);

  watchlistQueryOptions(): TaggedQueryOptions<
    WatchlistItem[],
    ReturnType<typeof queryKeys.watchlist>
  > {
    return queryOptions({
      queryKey: queryKeys.watchlist(),
      queryFn: (): Promise<WatchlistItem[]> => this.fetchWatchlist(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  listsQueryOptions(): TaggedQueryOptions<List[], ReturnType<typeof queryKeys.lists>> {
    return queryOptions({
      queryKey: queryKeys.lists(),
      queryFn: (): Promise<List[]> => this.fetchLists(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  listItemsQueryOptions(
    listId: number | undefined,
  ): TaggedQueryOptions<ListItem[], ReturnType<typeof queryKeys.listItems>> {
    return queryOptions({
      queryKey: queryKeys.listItems(listId),
      queryFn: (): Promise<ListItem[]> => this.fetchListItems(listId!),
      enabled: listId != null,
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  fetchWatchlist(): Promise<WatchlistItem[]> {
    return lastValueFrom(
      this.http
        .get<WatchlistItem[]>(API.watchlist)
        .pipe(parseResponse(watchlistItemSchema.array()), rateLimit()),
    );
  }

  fetchLists(): Promise<List[]> {
    return lastValueFrom(
      this.http.get<List[]>(API.lists).pipe(parseResponse(listSchema.array()), rateLimit()),
    );
  }

  fetchListItems(listId: number): Promise<ListItem[]> {
    return lastValueFrom(
      this.http
        .get<ListItem[]>(toUrl(API.listItems, [listId]))
        .pipe(parseResponse(listItemSchema.array()), rateLimit()),
    );
  }

  addList(list: Partial<List>, userId = 'me'): Observable<List> {
    return this.http.post<List>(toUrl(API.listAdd, [userId]), list);
  }

  removeList(list: Partial<List>, userId = 'me'): Observable<void> {
    return this.http.delete<void>(toUrl(API.listRemove, [userId, list.ids?.slug]));
  }

  addToWatchlist(show: Show): Observable<AddToWatchlistResponse> {
    return this.http.post<AddToWatchlistResponse>(API.syncWatchlist, {
      shows: [{ ids: show.ids }],
    });
  }

  removeFromWatchlist(show: Show): Observable<RemoveFromWatchlistResponse> {
    return this.http.post<RemoveFromWatchlistResponse>(API.syncWatchlistRemove, {
      shows: [{ ids: show.ids }],
    });
  }

  addShowsToList(listId: number, showIds: number[], userId = 'me'): Observable<AddToListResponse> {
    return this.http.post<AddToListResponse>(toUrl(API.listAddShow, [userId, listId]), {
      shows: showIds.map((showId) => ({
        ids: {
          trakt: showId,
        },
      })),
    });
  }

  removeShowsFromList(
    listId: number,
    showIds: number[],
    userId = 'me',
  ): Observable<RemoveFromListResponse> {
    return this.http.post<RemoveFromListResponse>(toUrl(API.listRemoveShow, [userId, listId]), {
      shows: showIds.map((showId) => ({
        ids: {
          trakt: showId,
        },
      })),
    });
  }
}
