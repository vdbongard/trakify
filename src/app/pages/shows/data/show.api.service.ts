import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, Observable } from 'rxjs';
import { QueryClient, queryOptions } from '@tanstack/angular-query';
import { TranslationService } from './translation.service';
import { fetchParsed } from '@helper/fetchParsed';
import { createNon404Retry } from '@helper/queryRetry';
import { requestPagesUntilEmpty } from '@helper/requestPagesUntilEmpty';
import { toUrl } from '@helper/toUrl';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import {
  DISCOVERY_STALE_TIME,
  TIER_1_QUERY_DEFAULTS,
  TIER_2_GC_TIME,
  TIER_2_QUERY_DEFAULTS,
  TRAKT_PAGE_SIZE,
} from '@constants';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { TaggedQueryOptions } from '@type/Query';
import type { ShowsProgressOverviewMap } from '@type/ShowProgress';
import {
  ShowProgress,
  ShowProgressOverview,
  showProgressOverviewSchema,
  showProgressSchema,
} from '@type/trakt/progress';
import {
  Show,
  ShowHidden,
  showHiddenSchema,
  ShowPeople,
  showPeopleSchema,
  showSchema,
  ShowWatched,
  showWatchedSchema,
} from '@type/trakt/show';
import type {
  AddToHistoryResponse,
  AddToUsersResponse,
  RemoveFromHistoryResponse,
  RemoveFromUsersResponse,
} from '@type/TraktResponse';

@Injectable({
  providedIn: 'root',
})
export class ShowApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly translationService = inject(TranslationService);

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  showsWatchedQueryOptions(): TaggedQueryOptions<
    ShowWatched[],
    ReturnType<typeof queryKeys.showsWatched>
  > {
    return queryOptions({
      queryKey: queryKeys.showsWatched(),
      queryFn: (): Promise<ShowWatched[]> => this.fetchShowsWatched(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showsHiddenQueryOptions(): TaggedQueryOptions<
    ShowHidden[],
    ReturnType<typeof queryKeys.showsHidden>
  > {
    return queryOptions({
      queryKey: queryKeys.showsHidden(),
      queryFn: (): Promise<ShowHidden[]> => this.fetchShowsHidden(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showsProgressOverviewQueryOptions(): TaggedQueryOptions<
    ShowsProgressOverviewMap,
    ReturnType<typeof queryKeys.showsProgressOverview>
  > {
    return queryOptions({
      queryKey: queryKeys.showsProgressOverview(),
      queryFn: (): Promise<ShowsProgressOverviewMap> => this.fetchShowsProgressOverview(),
      ...TIER_1_QUERY_DEFAULTS,
    });
  }

  showProgressQueryOptions(
    showIdTrakt: number | undefined,
  ): TaggedQueryOptions<ShowProgress, ReturnType<typeof queryKeys.showProgress>> {
    return queryOptions({
      queryKey: queryKeys.showProgress(showIdTrakt),
      queryFn: (): Promise<ShowProgress> => this.requestShowProgress(showIdTrakt!),
      enabled: showIdTrakt != null,
      ...TIER_2_QUERY_DEFAULTS,
    });
  }

  showQueryOptions(
    slug: string | undefined,
  ): TaggedQueryOptions<Show, ReturnType<typeof queryKeys.show>> {
    const normalizedSlug = slug?.trim() ?? '';
    return queryOptions({
      queryKey: queryKeys.show(normalizedSlug),
      queryFn: (): Promise<Show> => this.requestShow(normalizedSlug),
      enabled: normalizedSlug.length > 0,
      staleTime: Infinity,
      gcTime: TIER_2_GC_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
      meta: { persist: true },
    });
  }

  showPeopleQueryOptions(
    showId: number | undefined,
  ): TaggedQueryOptions<ShowPeople, ReturnType<typeof queryKeys.showPeople>> {
    return queryOptions({
      queryKey: queryKeys.showPeople(showId),
      queryFn: (): Promise<ShowPeople> => this.fetchShowPeople(showId!),
      enabled: showId != null,
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
    });
  }

  fetchShowsWatched(): Promise<ShowWatched[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowWatched>((page) =>
        this.http
          .get<ShowWatched[]>(toUrl(API.syncWatchedShows, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showWatchedSchema.array()), rateLimit()),
      ),
    );
  }

  fetchShowsHidden(): Promise<ShowHidden[]> {
    return lastValueFrom(
      requestPagesUntilEmpty<ShowHidden>((page) =>
        this.http
          .get<ShowHidden[]>(toUrl(API.showsHidden, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showHiddenSchema.array()), rateLimit()),
      ),
    );
  }

  async fetchShowsProgressOverview(): Promise<ShowsProgressOverviewMap> {
    const overviews = await lastValueFrom(
      requestPagesUntilEmpty<ShowProgressOverview>((page) =>
        this.http
          .get<ShowProgressOverview[]>(toUrl(API.syncProgressShows, [page, TRAKT_PAGE_SIZE]))
          .pipe(parseResponse(showProgressOverviewSchema.array()), rateLimit()),
      ),
    );

    const overviewMap: ShowsProgressOverviewMap = {};
    for (const overview of overviews) {
      overviewMap[String(overview.show.ids.trakt)] = {
        ...overview.progress,
        last_watched_at: overview.progress.last_watched_at ?? null,
      };
    }
    return overviewMap;
  }

  fetchShowPeople(showId: number): Promise<ShowPeople> {
    return fetchParsed(
      this.http.get<ShowPeople>(toUrl(API.showPeople, [showId])),
      showPeopleSchema,
    );
  }

  addShowAsSeen(show: Show): Observable<AddToHistoryResponse> {
    return this.http.post<AddToHistoryResponse>(API.syncHistory, {
      shows: [show],
    });
  }

  removeShowAsSeen(show: Show): Observable<RemoveFromHistoryResponse> {
    return this.http.post<RemoveFromHistoryResponse>(API.syncHistoryRemove, {
      shows: [show],
    });
  }

  addShowHidden(show: Show): Observable<AddToUsersResponse> {
    return this.http.post<AddToUsersResponse>(API.showAddHidden, {
      shows: [show],
    });
  }

  removeShowHidden(show: Show): Observable<RemoveFromUsersResponse> {
    return this.http.post<RemoveFromUsersResponse>(API.showRemoveHidden, {
      shows: [show],
    });
  }

  private requestShowProgress(showIdTrakt: number): Promise<ShowProgress> {
    return lastValueFrom(
      this.http
        .get<ShowProgress>(toUrl(API.showProgress, [showIdTrakt]))
        .pipe(parseResponse(showProgressSchema), rateLimit()),
    );
  }

  private async requestShow(showId: string): Promise<Show> {
    const show = await fetchParsed(this.http.get<Show>(toUrl(API.show, [showId])), showSchema);
    await this.translationService.ensureShowsTranslations([show]);
    return show;
  }
}
