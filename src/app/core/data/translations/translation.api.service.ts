import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { queryOptions } from '@tanstack/angular-query';
import { ConfigService } from '@core/config/config.service';
import { fetchParsed } from '@core/http/fetch-parsed';
import { toUrl } from '@core/http/to-url';
import { isDefaultLanguage } from './translation.helpers';
import { API } from '@core/http/api';
import { queryKeys } from '@core/query/query-keys';
import type { TaggedQueryOptions } from '@type/Query';
import type { Translation } from '@type/trakt/common';
import { translationSchema } from '@type/trakt/common';
import type { TranslationEntry } from './translation.types';

@Injectable({
  providedIn: 'root',
})
export class TranslationApiService {
  private readonly http = inject(HttpClient);
  private readonly configService = inject(ConfigService);

  showTranslationQueryOptions(
    showIdTrakt: number | undefined,
    language = this.currentLanguage(),
  ): TaggedQueryOptions<TranslationEntry, ReturnType<typeof queryKeys.showTranslation>> {
    return this.createQueryOptions(
      queryKeys.showTranslation(showIdTrakt, language),
      (): Promise<TranslationEntry> => this.requestShowTranslation(showIdTrakt!, language),
      showIdTrakt != null && !isDefaultLanguage(language),
    );
  }

  episodeTranslationQueryOptions(
    showIdTrakt: number | undefined,
    seasonNumber: number | undefined,
    episodeNumber: number | undefined,
    language = this.currentLanguage(),
  ): TaggedQueryOptions<TranslationEntry, ReturnType<typeof queryKeys.episodeTranslation>> {
    return this.createQueryOptions(
      queryKeys.episodeTranslation(showIdTrakt, seasonNumber, episodeNumber, language),
      (): Promise<TranslationEntry> =>
        this.requestEpisodeTranslation(showIdTrakt!, seasonNumber!, episodeNumber!, language),
      showIdTrakt != null &&
        seasonNumber != null &&
        episodeNumber != null &&
        !isDefaultLanguage(language),
    );
  }

  private currentLanguage(): string {
    return this.configService.config.signal().language;
  }

  private createQueryOptions<TKey extends readonly unknown[]>(
    queryKey: TKey,
    queryFn: () => Promise<TranslationEntry>,
    enabled: boolean,
  ): TaggedQueryOptions<TranslationEntry, TKey> {
    return queryOptions({
      queryKey,
      queryFn,
      enabled,
      staleTime: Infinity,
      gcTime: Infinity,
      refetchOnWindowFocus: false,
      retry: false,
      meta: { persist: true },
    });
  }

  private requestShowTranslation(showIdTrakt: number, language: string): Promise<TranslationEntry> {
    const url = toUrl(API.translationShow, [showIdTrakt, language.substring(0, 2)]);
    return this.requestTranslation(url);
  }

  private requestEpisodeTranslation(
    showIdTrakt: number,
    seasonNumber: number,
    episodeNumber: number,
    language: string,
  ): Promise<TranslationEntry> {
    const url = toUrl(API.translationEpisode, [
      showIdTrakt,
      seasonNumber,
      episodeNumber,
      language.substring(0, 2),
    ]);
    return this.requestTranslation(url);
  }

  private requestTranslation(url: string): Promise<TranslationEntry> {
    return fetchParsed(this.http.get<Translation[] | Translation>(url), translationSchema, {
      transformBeforeParse: (response) => (Array.isArray(response) ? response[0] : response),
      transformAfterParse: (translation) => translation ?? null,
      rateLimit: true,
    });
  }
}
