import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { lastValueFrom, map } from 'rxjs';
import { queryOptions } from '@tanstack/angular-query';
import { ConfigService } from '@services/config.service';
import { toUrl } from '@helper/toUrl';
import { isDefaultLanguage } from '@helper/translation';
import { parseResponse } from '@operator/parseResponse';
import { rateLimit } from '@operator/rateLimit';
import { API } from '@shared/api';
import { queryKeys } from '@shared/query-keys';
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
    return lastValueFrom(
      this.http.get<Translation[] | Translation>(url).pipe(
        map((res) => (Array.isArray(res) ? res[0] : res)),
        parseResponse(translationSchema),
        map((translation) => translation ?? null),
        rateLimit(),
      ),
    );
  }
}
