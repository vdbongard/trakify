import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { QueryClient, queryOptions } from '@tanstack/angular-query';
import { lastValueFrom } from 'rxjs';
import { DISCOVERY_STALE_TIME, TMDB_RATE_LIMIT_CONFIG } from '@constants';
import { fetchParsed } from '@helper/fetchParsed';
import { createNon404Retry } from '@helper/queryRetry';
import { toUrl } from '@helper/toUrl';
import { isDefaultLanguage } from '@helper/translation';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import { ConfigService } from '@services/config.service';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
import type { TaggedQueryOptions } from '@type/Query';
import { TmdbPerson, tmdbPersonSchema } from '@type/tmdb/person';
import {
  Person,
  PersonFull,
  personFullSchema,
  PersonShowCredits,
  personShowCreditsSchema,
  TraktPersonSearchResult,
  traktPersonSearchResultSchema,
} from '@type/trakt/person';

@Injectable({
  providedIn: 'root',
})
export class PersonApiService {
  private readonly http = inject(HttpClient);
  private readonly queryClient = inject(QueryClient);
  private readonly configService = inject(ConfigService);

  private readonly shouldRetry = createNon404Retry(this.queryClient);

  personQueryOptions(
    slug: string | undefined,
  ): TaggedQueryOptions<PersonFull, ReturnType<typeof queryKeys.person>> {
    const normalizedSlug = slug?.trim() ?? '';
    return queryOptions({
      queryKey: queryKeys.person(normalizedSlug),
      queryFn: (): Promise<PersonFull> => this.requestPerson(normalizedSlug),
      enabled: normalizedSlug.length > 0,
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
    });
  }

  personShowsQueryOptions(
    slug: string | undefined,
  ): TaggedQueryOptions<PersonShowCredits, ReturnType<typeof queryKeys.personShows>> {
    const normalizedSlug = slug?.trim() ?? '';
    return queryOptions({
      queryKey: queryKeys.personShows(normalizedSlug),
      queryFn: (): Promise<PersonShowCredits> => this.requestPersonShows(normalizedSlug),
      enabled: normalizedSlug.length > 0,
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
    });
  }

  personByTmdbIdQueryOptions(
    tmdbId: number | null | undefined,
  ): TaggedQueryOptions<Person | null, ReturnType<typeof queryKeys.personTmdbLookup>> {
    return queryOptions({
      queryKey: queryKeys.personTmdbLookup(tmdbId),
      queryFn: (): Promise<Person | null> => this.requestPersonByTmdbId(tmdbId!),
      enabled: tmdbId != null && Number.isFinite(tmdbId),
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
    });
  }

  tmdbPersonQueryOptions(
    tmdbId: number | null | undefined,
    language: string = this.configService.config.signal().language,
  ): TaggedQueryOptions<TmdbPerson, ReturnType<typeof queryKeys.tmdbPerson>> {
    return queryOptions({
      queryKey: queryKeys.tmdbPerson(tmdbId, language),
      queryFn: (): Promise<TmdbPerson> => this.requestTmdbPerson(tmdbId!, language),
      enabled: tmdbId != null && Number.isFinite(tmdbId),
      staleTime: DISCOVERY_STALE_TIME,
      refetchOnWindowFocus: false,
      retry: this.shouldRetry,
    });
  }

  private requestPerson(slug: string): Promise<PersonFull> {
    return fetchParsed(this.http.get<PersonFull>(toUrl(API.person, [slug])), personFullSchema);
  }

  private requestPersonShows(slug: string): Promise<PersonShowCredits> {
    return fetchParsed(
      this.http.get<PersonShowCredits>(toUrl(API.personShows, [slug])),
      personShowCreditsSchema,
    );
  }

  private async requestPersonByTmdbId(tmdbId: number): Promise<Person | null> {
    const results = await fetchParsed(
      this.http.get<TraktPersonSearchResult[]>(toUrl(API.personSearchByTmdb, [tmdbId])),
      traktPersonSearchResultSchema.array(),
    );
    return results[0]?.person ?? null;
  }

  private async requestTmdbPerson(tmdbId: number, language: string): Promise<TmdbPerson> {
    const localizedPerson = await this.fetchTmdbPersonRaw(tmdbId, language);
    if (isDefaultLanguage(language) || localizedPerson.biography?.trim()) {
      return localizedPerson;
    }

    const fallbackPerson = await this.fetchTmdbPersonRaw(tmdbId, 'en-US').catch(() => undefined);
    if (!fallbackPerson?.biography?.trim()) {
      return localizedPerson;
    }
    return {
      ...localizedPerson,
      biography: fallbackPerson.biography,
    };
  }

  private fetchTmdbPersonRaw(tmdbId: number, language: string): Promise<TmdbPerson> {
    return lastValueFrom(
      this.http
        .get<TmdbPerson>(toUrl(API.tmdbPerson, [tmdbId, language]))
        .pipe(parseResponse(tmdbPersonSchema), rateLimit(TMDB_RATE_LIMIT_CONFIG)),
    );
  }
}
