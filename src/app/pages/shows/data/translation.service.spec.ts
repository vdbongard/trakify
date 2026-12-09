import { computed, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { dehydrate, provideTanStackQuery, QueryClient } from '@tanstack/angular-query';
import { withPersistQueryClient } from '@tanstack/angular-query-persist-client';
import { TranslationService } from './translation.service';
import { ConfigService } from '@services/config.service';
import { QUERY_PERSISTER, QueryPersistenceService } from '@services/query-persistence.service';
import {
  createIndexedDbPersister,
  QUERY_CACHE_BUSTER,
  QUERY_CACHE_DB_NAME,
  shouldDehydrateQuery,
  TIER_2_GC_TIME,
} from '@shared/query-persistence';
import { queryKeys } from '@shared/query-keys';
import { deleteIndexedDb } from '@shared/mocks/indexed-db';
import { mockShow } from '@shared/mocks/mockShow';
import { resetRateLimit } from '@operator/rateLimit';

describe('TranslationService', () => {
  let service: TranslationService;
  let queryClient: QueryClient;
  let httpMock: HttpTestingController;
  let configSignal: ReturnType<typeof signal<{ language: string }>>;

  const showId = mockShow.ids.trakt;
  const otherShowId = 999;

  beforeEach(() => {
    resetRateLimit();
    localStorage.clear();
    configSignal = signal({ language: 'en-US' });
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTanStackQuery(() => queryClient),
        {
          provide: ConfigService,
          useValue: {
            config: {
              s: configSignal,
            },
          },
        },
      ],
    });

    service = TestBed.inject(TranslationService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  describe('Tier 1 query options', () => {
    it('configures Tier 1 persistence options with language in query keys', () => {
      const showOpts = service.showTranslationQueryOptions(showId, 'de-DE');
      const episodeOpts = service.episodeTranslationQueryOptions(showId, 1, 2, 'de-DE');

      expect(showOpts.queryKey).toEqual(queryKeys.showTranslation(showId, 'de-DE'));
      expect(showOpts.staleTime).toBe(Infinity);
      expect(showOpts.gcTime).toBe(Infinity);
      expect(showOpts.refetchOnWindowFocus).toBe(false);
      expect(showOpts.retry).toBe(false);
      expect(showOpts.meta).toEqual({ persist: true });
      expect(showOpts.enabled).toBe(true);

      expect(episodeOpts.queryKey).toEqual(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'));
      expect(episodeOpts.staleTime).toBe(Infinity);
      expect(episodeOpts.gcTime).toBe(Infinity);
      expect(episodeOpts.refetchOnWindowFocus).toBe(false);
      expect(episodeOpts.retry).toBe(false);
      expect(episodeOpts.meta).toEqual({ persist: true });
      expect(episodeOpts.enabled).toBe(true);
    });

    it('disables translation queries for en-US or missing identifiers', () => {
      expect(service.showTranslationQueryOptions(showId, 'en-US').enabled).toBe(false);
      expect(service.showTranslationQueryOptions(undefined, 'de-DE').enabled).toBe(false);
      expect(service.episodeTranslationQueryOptions(showId, 1, 2, 'en-US').enabled).toBe(false);
      expect(service.episodeTranslationQueryOptions(undefined, 1, 2, 'de-DE').enabled).toBe(false);
      expect(service.episodeTranslationQueryOptions(showId, undefined, 2, 'de-DE').enabled).toBe(
        false,
      );
      expect(service.episodeTranslationQueryOptions(showId, 1, undefined, 'de-DE').enabled).toBe(
        false,
      );
    });
  });

  describe('synchronous cache reads and signal reactivity', () => {
    it('notifies reactive computeds immediately when translations land in or are removed from QueryClient', () => {
      configSignal.set({ language: 'de-DE' });
      const showTitle = computed(() => service.translateShow(mockShow).title);
      const episodeTitle = computed(
        () => service.getEpisodeTranslation(mockShow, 1, 2)?.title ?? 'Original Episode',
      );

      expect(showTitle()).toBe('Test Show');
      expect(episodeTitle()).toBe('Original Episode');

      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), {
        title: 'Test Show (DE)',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Folge 2',
      });

      expect(showTitle()).toBe('Test Show (DE)');
      expect(episodeTitle()).toBe('Folge 2');

      service.removeShowTranslation(showId);
      service.removeShowsEpisodesTranslation(mockShow);

      expect(showTitle()).toBe('Test Show');
      expect(episodeTitle()).toBe('Original Episode');
    });
  });

  describe('ensureShowTranslation and ensureEpisodeTranslation', () => {
    it('caches an empty Trakt translation array as null without refetching', async () => {
      configSignal.set({ language: 'de-DE' });

      const pending = service.ensureEpisodeTranslation(mockShow, 1, 3);
      await Promise.resolve();

      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/3/translations/de`)
        .flush([]);

      await expect(pending).resolves.toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 3, 'de-DE')),
      ).toBeNull();

      await expect(service.ensureEpisodeTranslation(mockShow, 1, 3)).resolves.toBeUndefined();
    });

    it('tolerates 404 without caching while propagating non-404 errors', async () => {
      configSignal.set({ language: 'de-DE' });

      const notFoundPromise = service.ensureEpisodeTranslation(mockShow, 1, 9);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/9/translations/de`)
        .flush({}, { status: 404, statusText: 'Not Found' });

      await expect(notFoundPromise).resolves.toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 9, 'de-DE')),
      ).toBeUndefined();

      const serverErrorPromise = service.ensureEpisodeTranslation(mockShow, 1, 10);
      await Promise.resolve();
      httpMock
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/10/translations/de`)
        .flush({}, { status: 500, statusText: 'Server Error' });

      await expect(serverErrorPromise).rejects.toThrow();
    });
  });

  describe('eviction and language switching', () => {
    it('evicts stale episode translations for a show while keeping the current next episode', () => {
      configSignal.set({ language: 'de-DE' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Old Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'), {
        title: 'Next Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE'), {
        title: 'Other Show Ep',
      });

      service.evictStaleEpisodeTranslations(showId, 1, 2, 'de-DE');

      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 2, 'de-DE'))).toEqual(
        { title: 'Next Ep' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE')),
      ).toEqual({ title: 'Other Show Ep' });
    });

    it('removes orphaned show and episode translations for deleted shows', () => {
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'Keep' });
      queryClient.setQueryData(queryKeys.showTranslation(otherShowId, 'de-DE'), { title: 'Drop' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'Keep Ep',
      });
      queryClient.setQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE'), {
        title: 'Drop Ep',
      });

      service.removeOrphanedTranslations([showId]);

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toEqual({
        title: 'Keep',
      });
      expect(
        queryClient.getQueryData(queryKeys.showTranslation(otherShowId, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'))).toEqual(
        { title: 'Keep Ep' },
      );
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(otherShowId, 1, 1, 'de-DE')),
      ).toBeUndefined();
    });

    it('evicts outdated translation queries when switching languages or switching back to en-US', () => {
      configSignal.set({ language: 'de-DE' });
      TestBed.tick();

      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'DE Show' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'DE Ep',
      });
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'fr-FR'), { title: 'FR Show' });
      queryClient.setQueryData(['unrelated'], 'keep');

      configSignal.set({ language: 'fr-FR' });
      TestBed.tick();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'fr-FR'))).toEqual({
        title: 'FR Show',
      });
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');

      configSignal.set({ language: 'en-US' });
      TestBed.tick();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'fr-FR'))).toBeUndefined();
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');
    });

    it('clears all translation queries without affecting unrelated queries on clearCache', () => {
      queryClient.setQueryData(queryKeys.showTranslation(showId, 'de-DE'), { title: 'DE Show' });
      queryClient.setQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE'), {
        title: 'DE Ep',
      });
      queryClient.setQueryData(['unrelated'], 'keep');

      service.clearCache();

      expect(queryClient.getQueryData(queryKeys.showTranslation(showId, 'de-DE'))).toBeUndefined();
      expect(
        queryClient.getQueryData(queryKeys.episodeTranslation(showId, 1, 1, 'de-DE')),
      ).toBeUndefined();
      expect(queryClient.getQueryData(['unrelated'])).toBe('keep');
    });
  });

  describe('Tier 1 IndexedDB persistence round-trip', () => {
    let dbName: string;

    beforeEach(() => {
      dbName = `${QUERY_CACHE_DB_NAME}-translation-test-${crypto.randomUUID()}`;
    });

    afterEach(async () => {
      await deleteIndexedDb(dbName);
    });

    it('persists Show and Episode translations in IndexedDB as Tier 1 and restores them even after 14 days', async () => {
      TestBed.resetTestingModule();

      const firstPersister = createIndexedDbPersister({ dbName });
      const firstConfig = signal({ language: 'de-DE' });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: firstPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ConfigService, useValue: { config: { s: firstConfig } } },
        ],
      });

      const firstPersistence = TestBed.inject(QueryPersistenceService);
      await firstPersistence.whenRestored();

      const firstTranslations = TestBed.inject(TranslationService);
      const firstClient = TestBed.inject(QueryClient);
      const firstHttp = TestBed.inject(HttpTestingController);

      const showPromise = firstTranslations.ensureShowTranslation(mockShow);
      const episodePromise = firstTranslations.ensureEpisodeTranslation(mockShow, 1, 2);
      await Promise.resolve();

      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/translations/de`)
        .flush([{ title: 'Breaking Bad (DE)' }]);
      firstHttp
        .expectOne(`https://api.trakt.tv/shows/${showId}/seasons/1/episodes/2/translations/de`)
        .flush([{ title: 'Die Katze ist im Sack' }]);

      await Promise.all([showPromise, episodePromise]);
      firstHttp.verify();

      const dehydrated = dehydrate(firstClient, { shouldDehydrateQuery });
      const agedTimestamp = Date.now() - TIER_2_GC_TIME - 60_000;
      for (const query of dehydrated.queries) {
        query.state.dataUpdatedAt = agedTimestamp;
      }
      await firstPersister.persistClient({
        timestamp: agedTimestamp,
        buster: QUERY_CACHE_BUSTER,
        clientState: dehydrated,
      });

      TestBed.resetTestingModule();

      const secondPersister = createIndexedDbPersister({ dbName });
      const secondConfig = signal({ language: 'de-DE' });
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: QUERY_PERSISTER, useValue: secondPersister },
          provideTanStackQuery(
            () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
            withPersistQueryClient(() => inject(QueryPersistenceService).createPersistOptions()),
          ),
          { provide: ConfigService, useValue: { config: { s: secondConfig } } },
        ],
      });

      const secondPersistence = TestBed.inject(QueryPersistenceService);
      await secondPersistence.whenRestored();

      const secondTranslations = TestBed.inject(TranslationService);
      const secondClient = TestBed.inject(QueryClient);
      httpMock = TestBed.inject(HttpTestingController);

      expect(secondTranslations.getShowTranslation(mockShow)).toEqual({
        title: 'Breaking Bad (DE)',
      });
      expect(secondTranslations.getEpisodeTranslation(mockShow, 1, 2)).toEqual({
        title: 'Die Katze ist im Sack',
      });
      const showQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.showTranslation(showId, 'de-DE') });
      const episodeQuery = secondClient
        .getQueryCache()
        .find({ queryKey: queryKeys.episodeTranslation(showId, 1, 2, 'de-DE') });
      expect(showQuery?.gcTime).toBe(Infinity);
      expect(showQuery?.state.isInvalidated).toBe(false);
      expect(episodeQuery?.gcTime).toBe(Infinity);
      expect(episodeQuery?.state.isInvalidated).toBe(false);

      await expect(secondTranslations.ensureShowTranslation(mockShow)).resolves.toEqual({
        title: 'Breaking Bad (DE)',
      });
      await expect(secondTranslations.ensureEpisodeTranslation(mockShow, 1, 2)).resolves.toEqual({
        title: 'Die Katze ist im Sack',
      });
    });
  });
});
